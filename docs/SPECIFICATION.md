# LaundryGo Feature Specification (Exam 12)

## 1. Domain Constants & Shared Formulas
- **System date (`TODAY`)**: Configured via `LAUNDRYGO_TODAY` (`2026-12-22` by default).
- **Order statuses**: `RECEIVED`, `READY`, `PICKED_UP`, `CANCELLED`.
- **Service codes**: `WASH_FOLD`, `DRY_CLEAN`, `BEDDING`.
- **Wash fee**: `washFee = weightKg * serviceType.pricePerKg` (integer VND).
- **Daily machine capacity**: Sum of `weightKg` of all orders with the same `service_type_id` and `wash_date`, excluding `CANCELLED` orders (and excluding the order itself when rescheduling). Total equal to `dailyCapacityKg` is allowed; strictly greater than `dailyCapacityKg` violates capacity (`409`).
- **Holding fee formula (`calculateHoldingFee(days)`)** (used for both reschedule fee in 4.2 and storage fee in 4.3):
  - `days <= 0` -> `0`
  - `days == 1` -> `6,000`
  - `days >= 2` -> `6,000 + (days - 1) * 9,000`
  - Examples: 1 day = `6,000`; 2 days = `15,000`; 3 days = `24,000`; 4 days = `33,000`; 5 days = `42,000`; 7 days = `60,000`.

---

## 2. Database Schema Extensions (via Hibernate `ddl-auto=update`)
`database/init.sql` is NOT modified. Hibernate automatically applies these additive schema updates:

1. **Columns added to `laundry_orders`**:
   - `payment_method VARCHAR(20) NULL` — stores `CASH` or `CARD` on pickup.
   - `lost_weight_kg INT NOT NULL DEFAULT 0` — kg lost in a partial-loss pickup (default `0`).
   - `compensation_amount INT NOT NULL DEFAULT 0` — compensation VND for partial loss (default `0`).
   - `loss_note VARCHAR(255) NULL` — optional incident note for partial loss.

2. **New table `reschedule_logs`**:
   - `id BIGINT AUTO_INCREMENT PRIMARY KEY`
   - `order_id BIGINT NOT NULL` (FK/reference to `laundry_orders.id`)
   - `old_wash_date DATE NOT NULL`
   - `new_wash_date DATE NOT NULL`
   - `moved_days INT NOT NULL`
   - `fee INT NOT NULL`
   - `rescheduled_date DATE NOT NULL` (equals `TODAY` when rescheduled)

---

## 3. Functional Requirements & Edge Cases

### 3.1. Order Filtering Bug Fix, Service Type Filter & Mark Ready (Section 4.1)

#### A. `GET /api/orders`
- Query params (all optional, combinable): `status`, `serviceType`, `washDate`.
- Validation:
  - `status` (non-empty): must be one of `RECEIVED`, `READY`, `PICKED_UP`, `CANCELLED` -> else `400`.
  - `serviceType` (non-empty): must be one of `WASH_FOLD`, `DRY_CLEAN`, `BEDDING` -> else `400`.
  - `washDate` (non-empty): must be strict `YYYY-MM-DD` real calendar date -> else `400`.
- Response `200`: `{ "orders": [...] }` sorted ascending by `id`.
- **Edge cases**:
  - Invalid `status` (e.g. `?status=DONE`) -> `400` (was `500`).
  - Invalid `washDate` (e.g. `?washDate=2026-13-01` or `2026-02-30` or `abc`) -> `400` (was `500`).
  - Invalid `serviceType` (e.g. `?serviceType=EXPRESS`) -> `400`.
  - Empty query param (e.g. `?status=&serviceType=&washDate=`) treated as unfiltered.
  - Combining all three filters returns intersection sorted by `id ASC`.

#### B. `POST /api/orders/{id}/ready`
- Transitions an order from `RECEIVED` to `READY`.
- Validation order:
  1. Order not found -> `404`.
  2. `order.status != RECEIVED` -> `409`.
  3. `order.washDate.isAfter(TODAY)` (not yet wash date) -> `409`.
- Effects:
  - `order.status = READY`
  - `order.pickupDeadline = TODAY.plusDays(2)`
- Response `200`: `{ "order": <updated order> }`.
- **Edge cases**:
  - `washDate == TODAY` (e.g. order #1 on `2026-12-22`) -> allowed (`washDate <= TODAY`), `pickupDeadline = 2026-12-24`.
  - `washDate < TODAY` (e.g. order #3 on `2026-12-21`) -> allowed, `pickupDeadline = 2026-12-24`.
  - `washDate > TODAY` (e.g. order #2 on `2026-12-24`) -> `409`.
  - Already `READY`, `PICKED_UP`, or `CANCELLED` -> `409`.
  - Unknown ID (e.g. `999`) -> `404`.

#### C. Frontend (4.1)
- Add service type `<select>` filter alongside status and washDate filters.
- Add "Giặt xong" action button for each `RECEIVED` order row; refreshes orders and displays success/error banner.

---

### 3.2. Order Rescheduling with Fee & Persistent History (Section 4.2)

#### A. `POST /api/orders/{id}/reschedule`
- Request body: `{ "newWashDate": "YYYY-MM-DD" }`.
- Validation order:
  1. Order not found -> `404`.
  2. `order.status != RECEIVED` (`READY`, `PICKED_UP`, `CANCELLED`) -> `409`.
  3. `newWashDate` must be present, valid strict calendar date `YYYY-MM-DD`, strictly after current `washDate` (`newWashDate > oldWashDate`), and `movedDays = newWashDate - oldWashDate <= 5` -> else `400`.
  4. `!oldWashDate.isAfter(TODAY)` (`oldWashDate <= TODAY`, i.e., today or in the past) -> `409`.
  5. `order.rescheduleCount >= 2` -> `409`.
  6. Daily capacity check on `newWashDate` for `order.serviceType` (sum of non-`CANCELLED` orders on `newWashDate`, excluding `order.id`, plus `order.weightKg` > `dailyCapacityKg`) -> `409`.
- Effects (atomic `@Transactional`):
  - `fee = calculateHoldingFee(movedDays)`
  - `order.washDate = newWashDate`
  - `order.rescheduleCount += 1`
  - `order.rescheduleFee += fee`
  - Insert `RescheduleLog(orderId, oldWashDate, newWashDate, movedDays, fee, rescheduledDate = TODAY)`.
- Response `200`: `{ "order": <updated order>, "fee": <int>, "history": [<RescheduleLog>...] }`.

#### B. `GET /api/orders/{id}` and `GET /api/orders/{id}/reschedules`
- Order not found -> `404`.
- `GET /api/orders/{id}` returns `{ "order": <order>, "history": [<RescheduleLog>...] }`.
- `GET /api/orders/{id}/reschedules` returns `{ "orderId": <id>, "history": [<RescheduleLog>...] }`.
- History ordered by `id ASC`.

- **Edge cases**:
  - Moving by 1 day -> `fee = 6,000`; moving by 2..5 days -> `6,000 + (days - 1) * 9,000`.
  - Moving by 0 days (`newWashDate == oldWashDate`), earlier date, or 6+ days -> `400`.
  - Non-existent calendar date (e.g. `2026-02-29` or `2026-12-32`) or missing body -> `400`.
  - Order with `washDate == TODAY` (e.g. #1) or `washDate < TODAY` (e.g. #3) -> `409`.
  - Order already rescheduled 2 times (e.g. #6) -> `409`.
  - Order in `CANCELLED` (e.g. #10), `READY` (e.g. #12), or `PICKED_UP` (e.g. #17) -> `409` (checked before `movedDays > 5` so picking any future date still returns `409`).
  - Capacity check: exact match `bookedKg + weightKg == dailyCapacityKg` -> `200` allowed; `CANCELLED` orders on target day do NOT count toward capacity.
  - Failed capacity check leaves `washDate`, `rescheduleCount`, `rescheduleFee`, and `reschedule_logs` unchanged.

#### C. Frontend (4.2)
- Each `RECEIVED` order has a "Dời lịch" button opening an inline/modal form to pick `newWashDate` and submit.
- Every order has a "Lịch sử" button showing its persisted `reschedule_logs` fetched from MySQL (remains intact after page reload).

---

### 3.3. Customer Pickup, Loyalty Points, Partial Loss Rule & Customer Report (Section 4.3)

#### A. `POST /api/orders/{id}/pickup`
- Request body:
  ```json
  {
    "paymentMethod": "CASH",
    "lostWeightKg": 0,
    "lossNote": ""
  }
  ```
  (`paymentMethod` is required; `lostWeightKg` and `lossNote` are optional and omitted for normal pickups.)
- Validation order:
  1. Order not found -> `404`.
  2. `order.status != READY` (`RECEIVED`, `PICKED_UP`, `CANCELLED`) -> `409`.
  3. `paymentMethod` must be `"CASH"` or `"CARD"` -> missing/empty/other -> `400`.
  4. Optional `lostWeightKg` (if provided): must satisfy `0 <= lostWeightKg < order.weightKg` -> else `400`.
- Standard pickup calculation (`lostWeightKg == null || lostWeightKg == 0`):
  - `lateDays = max(0, ChronoUnit.DAYS.between(order.pickupDeadline, TODAY))`
  - `storageFee = min(calculateHoldingFee(lateDays), order.washFee)`
  - `pointsEarned = (lateDays == 0) ? (order.washFee / 10000) : 0`
  - `compensationAmount = 0`
- Effects (atomic `@Transactional`):
  - Add `pointsEarned` to `order.customer.points` and save `customer`.
  - Update `order`: `storageFee`, `pointsEarned`, `paymentMethod`, `lostWeightKg`, `compensationAmount`, `lossNote`, `status = PICKED_UP`, `pickedUpDate = TODAY`.
- Response `200`: `{ "order": <updated order> }`.
- **Edge cases**:
  - Picked up on exact `pickupDeadline` (`TODAY == pickupDeadline`, e.g. #12) -> `lateDays = 0`, `storageFee = 0`, `pointsEarned = washFee / 10000`.
  - Picked up early (`TODAY < pickupDeadline`) -> `lateDays = 0`, `storageFee = 0`, full points earned.
  - Picked up 1+ days late -> `pointsEarned = 0`, `storageFee = min(holdingFee(lateDays), washFee)`.
  - Storage fee cap: e.g. order #15 (`washFee = 40,000`, `lateDays = 7`, raw fee `60,000`) -> capped at `40,000`.
  - After `PICKED_UP`, calling `/ready`, `/reschedule`, or `/pickup` again -> `409`.

#### B. Self-Decided Business Rule: Partial Item Loss (Quy tắc tự quyết – Mục 4.3)
- **Câu hỏi (Question)**:
  Khi khách hàng đến lấy đơn đang ở trạng thái `READY` nhưng tiệm phát hiện bị thất lạc một phần đồ (`lostWeightKg > 0` trên tổng `weightKg`), hệ thống xử lý tiền bồi thường, phí lưu kho và điểm thưởng như thế nào?
- **Quyết định (Decision)**:
  - Thông tin thất lạc là **không bắt buộc** trên `POST /api/orders/{id}/pickup` thông qua 2 trường tùy chọn: `lostWeightKg` (số nguyên kg bị thất lạc, mặc định `0`) và `lossNote` (mô tả tùy chọn). Lấy đồ bình thường chỉ cần gửi `{ "paymentMethod": "CASH" | "CARD" }`.
  - Kiểm tra hợp lệ: `lostWeightKg` phải thỏa `0 <= lostWeightKg < order.weightKg` (thất lạc *một phần*, không thể âm và không thể lớn hơn hoặc bằng tổng số kg của đơn); vi phạm -> `400`.
  - Khi `lostWeightKg > 0`:
    1. **Bồi thường (`compensationAmount`)**: Tiệm bồi thường bằng **2 lần tiền giặt của phần đồ bị thất lạc**:
       `compensationAmount = lostWeightKg * order.serviceType.pricePerKg * 2` (số nguyên VND), lưu vào cột `compensation_amount` của đơn.
    2. **Phí lưu kho (`storageFee`)**: **Miễn toàn bộ (`storageFee = 0`)** kể cả khi khách lấy trễ hạn, vì sai sót không giao đủ đồ thuộc về phía tiệm.
    3. **Điểm thưởng (`pointsEarned`)**: Tính theo **phần tiền giặt thực tế giao được** nếu lấy đúng hạn (`lateDays == 0`):
       `pointsEarned = ((order.weightKg - lostWeightKg) * order.serviceType.pricePerKg) / 10000`; nếu lấy trễ hạn (`lateDays >= 1`) thì `pointsEarned = 0`. Cộng `pointsEarned` vào `customer.points`.
    4. **Tiền giặt gốc (`washFee`)**: Giữ nguyên giá trị `washFee` đã tính khi tạo đơn để đảm bảo minh bạch đối soát và không làm sai lệch công thức tổng tiền báo cáo (`washFee + rescheduleFee + storageFee`), trong khi khoản bồi thường được ghi nhận riêng ở `compensationAmount`.
- **Lý do (Reason)**:
  - Không làm gián đoạn luồng lấy đồ thông thường (vẫn chỉ yêu cầu `paymentMethod`).
  - Mức bồi thường `2 × giá dịch vụ/kg × số kg mất` công bằng cho khách, tỷ lệ trực tiếp theo bảng giá `service_types` trong CSDL (không viết cứng số tiền, hoạt động đúng trên mọi bộ dữ liệu chấm bài).
  - Miễn phí lưu kho thể hiện trách nhiệm của tiệm khi để thất lạc đồ.
  - Tính điểm thưởng trên phần đồ giao đủ khi đúng hạn đảm bảo khách vẫn được ghi nhận phần dịch vụ hoàn thành.
- **Ca kiểm (Test Case)** (dữ liệu mẫu `init.sql`, `TODAY = 2026-12-22`):
  - Đơn #12: Khách #6 (`Dang Gia Bao`, `points = 60`), dịch vụ `WASH_FOLD` (`20.000/kg`), `weightKg = 7`, `washFee = 140.000`, `status = READY`, `pickupDeadline = 2026-12-22` (`lateDays = 0`).
  - Gọi `POST /api/orders/12/pickup` với `{ "paymentMethod": "CASH", "lostWeightKg": 2, "lossNote": "Thất lạc 2kg áo sơ mi" }`:
    - Kết quả mong đợi (`200`): `status = PICKED_UP`, `pickedUpDate = "2026-12-22"`, `paymentMethod = "CASH"`, `storageFee = 0`, `lostWeightKg = 2`, `compensationAmount = 80000` (`2 * 20000 * 2`), `pointsEarned = 10` (`(7 - 2) * 20000 / 10000`), điểm khách #6 tăng từ `60` lên `70`.
  - Ca biên lỗi: Gọi với `lostWeightKg = 7` (bằng tổng `weightKg`) hoặc `lostWeightKg = -1` -> trả về `400`.
  - Ca kiểm trễ hạn + thất lạc: Đơn #14 (`BEDDING`, `30.000/kg`, `weightKg = 6`, `pickupDeadline = 2026-12-18`, trễ 4 ngày) với `lostWeightKg = 1` -> `storageFee = 0` (được miễn), `compensationAmount = 60000`, `pointsEarned = 0`.

#### C. `GET /api/reports/customers?from=YYYY-MM-DD&to=YYYY-MM-DD`
- Validation:
  - Both `from` and `to` are required and must be valid strict calendar dates (`YYYY-MM-DD`) -> else `400`.
  - `from.isAfter(to)` -> `400`.
- Query logic:
  - Select all orders with `status == PICKED_UP` and `pickedUpDate != null` and `from <= pickedUpDate <= to` (inclusive).
  - Group by `customer.id`, include only customers with `pickedUpOrders >= 1`.
  - Per customer row:
    - `customerId`
    - `customerName`
    - `pickedUpOrders`: count of matching orders
    - `lateOrders`: count where `pickupDeadline != null && pickedUpDate.isAfter(pickupDeadline)`
    - `totalAmount`: sum of `washFee + rescheduleFee + storageFee`
  - Sort ascending by `customerId`. No ranking column.
- Response `200`: `{ "from": "...", "to": "...", "customers": [...] }`.
- **Edge cases**:
  - Missing `from` or `to`, invalid date (e.g. `2026-02-30`), or `from > to` -> `400`.
  - `from == to` -> valid single-day range.
  - Range with no picked-up orders -> `200` with `"customers": []`.
  - Orders with status `READY`, `RECEIVED`, `CANCELLED` are excluded even if dates fall in range.

#### D. Frontend (4.3)
- Each `READY` order row has a "Lấy đồ" button opening a pickup form with required `paymentMethod` (`CASH` / `CARD`) and an optional "Thất lạc một phần" section (`lostWeightKg`, `lossNote`).
- Display updated order fields (payment method, storage fee, points earned, compensation if > 0) and customer points.
- Dedicated "Báo cáo theo khách" card with `from` and `to` date inputs, "Xem báo cáo" button, and report table (Mã khách, Tên khách, Số đơn đã lấy, Số đơn lấy trễ, Tổng tiền).

---

## 4. Out of Scope (Phạm vi không làm)
The following are explicitly out of scope and MUST NOT be implemented:
- Modifying `laundrygo-orders/database/init.sql` or changing `LAUNDRYGO_TODAY`.
- Modifying `sample-agent.diff`.
- Authentication, authorization, login, or role-based access control.
- Order cancellation (`CANCELLED`), order deletion, or editing weight/service type of existing orders.
- Customer or ServiceType CRUD endpoints.
- Customer ranking/leaderboard in the customer report (explicitly forbidden by spec: "Không xếp hạng").
- Automated external notifications (email/SMS) or payment gateway integration.
