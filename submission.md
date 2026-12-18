# PHIẾU NỘP BÀI – HACKATHON 01

- **Mã đề:** 12
- **Họ và tên:** Nguyễn Văn Ánh
- **Lớp:** HN-KS24-CNTT4
- **Link repository GitHub:** https://github.com/hi-ka-ri/HN-KS24-CNTT4_AIDD_Hackathon01.git
- **Hệ điều hành:** Windows
- **Phiên bản Java, Node.js:** Java 17.0.19 (Spring Boot runtime / Gradle toolchain Java 17), Node.js v24.18.0

---

## 1. Tài liệu chuẩn bị trước khi giao việc cho agent (mục 4.5)

Ghi đường dẫn các tệp quy ước dự án, đặc tả và kế hoạch trong repository (giảng viên chấm trực tiếp trên các tệp này). Ghi rõ tệp và mục chứa quyết định của bạn về trường hợp đồ giặt bị thất lạc một phần (mục 4.3):

```text
- Quy ước dự án cho agent: docs/CONVENTIONS.md
- Tài liệu đặc tả (gồm trường hợp biên và phạm vi không làm): docs/SPECIFICATION.md
- Kế hoạch chia bước kèm cách kiểm: docs/PLAN.md
- Quyết định quy tắc tự quyết cho đồ giặt bị thất lạc một phần (mục 4.3):
  Tệp docs/SPECIFICATION.md, mục "3.3.B. Self-Decided Business Rule: Partial Item Loss (Quy tắc tự quyết – Mục 4.3)"
  (gồm đầy đủ Câu hỏi, Quyết định, Lý do và Ca kiểm).
```

---

## 2. Bằng chứng chạy thật – mục 4.1 (Lọc đơn, lọc theo dịch vụ, giặt xong)

Ghi đầu vào và kết quả chạy thật: ca thành công và ca lỗi (VD: trạng thái sai, ngày giặt sai, lọc dịch vụ kết hợp trạng thái, dịch vụ sai, giặt xong đơn chưa tới ngày giặt, giặt xong đơn không tồn tại).

```shell
# 1. Trạng thái sai (DONE -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/orders?status=DONE"

# 2. Ngày giặt sai (2026-13-01 -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/orders?washDate=2026-13-01"

# 3. Mã dịch vụ sai (EXPRESS -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/orders?serviceType=EXPRESS"

# 4. Lọc kết hợp serviceType + status + washDate (-> 200)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/orders?serviceType=WASH_FOLD&status=RECEIVED&washDate=2026-12-27"

# 5. Giặt xong đơn #3 (RECEIVED, washDate=2026-12-21 <= TODAY=2026-12-22 -> 200, pickupDeadline=2026-12-24)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/3/ready"

# 6. Giặt xong đơn #2 (chưa tới ngày giặt 2026-12-24 > TODAY -> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/2/ready"

# 7. Giặt xong đơn #12 (đã READY -> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/12/ready"

# 8. Giặt xong đơn #999 (không tồn tại -> 404)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/999/ready"
```

```text
=== 4.1.1 Invalid status (DONE) ===
{"error":"Invalid status filter"}
HTTP 400
=== 4.1.2 Invalid washDate (2026-13-01) ===
{"error":"washDate is not a valid calendar date"}
HTTP 400
=== 4.1.3 Invalid serviceType (EXPRESS) ===
{"error":"Invalid serviceType filter"}
HTTP 400
=== 4.1.4 Combined filter serviceType=WASH_FOLD&status=RECEIVED&washDate=2026-12-27 ===
{"orders":[{"id":8,"customer":{"id":2,"name":"Tran Van Hung","points":12},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":12,"washDate":"2026-12-27","washFee":240000,"status":"RECEIVED","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null},{"id":9,"customer":{"id":3,"name":"Le Minh Chau","points":0},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":15,"washDate":"2026-12-27","washFee":300000,"status":"RECEIVED","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null}]}
HTTP 200
=== 4.1.5 Mark ready #3 (RECEIVED, washDate=2026-12-21 <= TODAY) ===
{"order":{"id":3,"customer":{"id":3,"name":"Le Minh Chau","points":0},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":6,"washDate":"2026-12-21","washFee":120000,"status":"READY","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-24","storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200
=== 4.1.6 Mark ready #2 (RECEIVED, washDate=2026-12-24 > TODAY -> 409) ===
{"error":"Order cannot be marked ready before its wash date"}
HTTP 409
=== 4.1.7 Mark ready #12 (already READY -> 409) ===
{"error":"Only RECEIVED orders can be marked ready"}
HTTP 409
=== 4.1.8 Mark ready #999 (not found -> 404) ===
{"error":"Order not found"}
HTTP 404
```

---

## 3. Bằng chứng chạy thật – mục 4.2 (Dời lịch và lịch sử)

Ghi các ca: dời 1–2 ngày, dời từ 3 ngày, ngày mới vượt sức chứa, dời lần 3, ngày mới sai, đơn có ngày giặt là hôm nay, đơn đã huỷ, xem lịch sử.

```shell
# 1. Dời 1 ngày (#4: 2026-12-23 -> 2026-12-24, phí 6.000)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/4/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-24\"}'

# 2. Dời 3 ngày (#5: 2026-12-25 -> 2026-12-28, phí 6.000 + 2*9.000 = 24.000)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/5/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-28\"}'

# 3. Ngày mới vượt sức chứa (#16 8kg WASH_FOLD -> 2026-12-27 đã có 27/30kg -> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/16/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-27\"}'

# 4. Đơn CANCELLED không tính vào sức chứa (#2 DRY_CLEAN 3kg -> 2026-12-25: #10 CANCELLED 5kg bỏ qua, #11 6kg + 3kg = 9 <= 12 -> 200)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/2/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-25\"}'

# 5. Dời lần 3 (#6 đã dời 2 lần -> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/6/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-28\"}'

# 6. Ngày mới không tồn tại (2026-02-30 -> 400) và dời quá 5 ngày (#4 -> 2026-12-30 -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/4/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-02-30\"}'
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/4/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-30\"}'

# 7. Đơn có ngày giặt là hôm nay (#1 washDate=2026-12-22 -> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/1/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-23\"}'

# 8. Đơn đã huỷ (#10 CANCELLED -> 409) và đơn không tồn tại (#999 -> 404)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/10/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-26\"}'
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/999/reschedule" -H "Content-Type: application/json" -d '{\"newWashDate\":\"2026-12-26\"}'

# 9. Xem lịch sử dời lịch lưu trong MySQL (#5 và kiểm tra bảng reschedule_logs)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/orders/5"
mysql -u root -e "USE laundrygo_db; SELECT * FROM reschedule_logs;"
```

```text
=== 4.2.1 Reschedule 1 day (#4: 2026-12-23 -> 2026-12-24, fee 6000) ===
{"fee":6000,"order":{"id":4,"customer":{"id":4,"name":"Pham Quoc Dat","points":25},"serviceType":{"id":3,"code":"BEDDING","name":"Bedding","pricePerKg":30000,"dailyCapacityKg":20},"weightKg":8,"washDate":"2026-12-24","washFee":240000,"status":"RECEIVED","rescheduleCount":1,"rescheduleFee":6000,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null},"history":[{"id":1,"orderId":4,"oldWashDate":"2026-12-23","newWashDate":"2026-12-24","movedDays":1,"fee":6000,"rescheduledDate":"2026-12-22"}]}
HTTP 200
=== 4.2.2 Reschedule 3 days (#5: 2026-12-25 -> 2026-12-28, fee 24000) ===
{"fee":24000,"order":{"id":5,"customer":{"id":5,"name":"Vo Thu Trang","points":8},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":4,"washDate":"2026-12-28","washFee":80000,"status":"RECEIVED","rescheduleCount":1,"rescheduleFee":24000,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null},"history":[{"id":2,"orderId":5,"oldWashDate":"2026-12-25","newWashDate":"2026-12-28","movedDays":3,"fee":24000,"rescheduledDate":"2026-12-22"}]}
HTTP 200
=== 4.2.3 Exceed capacity (#16: 8kg WASH_FOLD -> 2026-12-27, 27+8=35 > 30 -> 409) ===
{"error":"Daily machine capacity of this service is full on the new day"}
HTTP 409
=== 4.2.4 Exact capacity / CANCELLED ignored (#2: 3kg DRY_CLEAN -> 2026-12-25, #10 CANCELLED 5kg ignored, #11 6kg + 3kg = 9 <= 12 -> 200) ===
{"fee":6000,"order":{"id":2,"customer":{"id":2,"name":"Tran Van Hung","points":12},"serviceType":{"id":2,"code":"DRY_CLEAN","name":"Dry Clean","pricePerKg":45000,"dailyCapacityKg":12},"weightKg":3,"washDate":"2026-12-25","washFee":135000,"status":"RECEIVED","rescheduleCount":1,"rescheduleFee":6000,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null},"history":[{"id":3,"orderId":2,"oldWashDate":"2026-12-24","newWashDate":"2026-12-25","movedDays":1,"fee":6000,"rescheduledDate":"2026-12-22"}]}
HTTP 200
=== 4.2.5 Reschedule 3rd time (#6 already rescheduleCount=2 -> 409) ===
{"error":"Maximum reschedule limit (2) reached"}
HTTP 409
=== 4.2.6 Invalid newWashDate (2026-02-30 -> 400) ===
{"error":"newWashDate is not a valid calendar date"}
HTTP 400
=== 4.2.7 Move > 5 days (#4: 2026-12-24 -> 2026-12-30, 6 days -> 400) ===
{"error":"One reschedule moves the wash date by at most 5 days"}
HTTP 400
=== 4.2.8 washDate == TODAY (#1: 2026-12-22 -> 409) ===
{"error":"Order wash date is today or has passed and cannot be rescheduled"}
HTTP 409
=== 4.2.9 CANCELLED order (#10 -> 409) ===
{"error":"Only RECEIVED orders can be rescheduled"}
HTTP 409
=== 4.2.10 Not found (#999 -> 404) ===
{"error":"Order not found"}
HTTP 404
=== 4.2.11 View persisted history (#5) ===
{"history":[{"id":2,"orderId":5,"oldWashDate":"2026-12-25","newWashDate":"2026-12-28","movedDays":3,"fee":24000,"rescheduledDate":"2026-12-22"}],"order":{"id":5,"customer":{"id":5,"name":"Vo Thu Trang","points":8},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":4,"washDate":"2026-12-28","washFee":80000,"status":"RECEIVED","rescheduleCount":1,"rescheduleFee":24000,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200

=== MySQL reschedule_logs ===
id	fee	moved_days	new_wash_date	old_wash_date	order_id	rescheduled_date
1	6000	1	2026-12-24	2026-12-23	4	2026-12-22
2	24000	3	2026-12-28	2026-12-25	5	2026-12-22
3	6000	1	2026-12-25	2026-12-24	2	2026-12-22
```

---

## 4. Bằng chứng chạy thật – mục 4.3 (Lấy đồ và báo cáo)

Ghi các ca: lấy đúng hạn có điểm thưởng, lấy trễ 1–2 ngày, lấy trễ từ 3 ngày, phí lưu kho chạm trần, lấy đơn chưa giặt xong, đồ thất lạc một phần (theo quyết định của bạn), báo cáo một khoảng ngày, báo cáo sai tham số.

```shell
# 1. Báo cáo theo khách từ 2026-12-10 đến 2026-12-21 (-> đúng 4 dòng: khách 1, 2, 5, 6)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/reports/customers?from=2026-12-10&to=2026-12-21"

# 2. Báo cáo sai tham số (from > to và thiếu to -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/reports/customers?from=2026-12-25&to=2026-12-10"
curl.exe -s -w "`nHTTP %{http_code}`n" "http://localhost:8080/api/reports/customers?from=2026-12-10"

# 3. Lấy đúng ngày hạn (#12 deadline=2026-12-22, CARD -> phí lưu kho 0, +14 điểm, khách #6 từ 60 -> 74)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/12/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CARD\"}'

# 4. Lấy trễ 2 ngày (#13 deadline=2026-12-20, CASH -> phí lưu kho 15.000, 0 điểm)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/13/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CASH\"}'

# 5. Lấy trễ 4 ngày (#14 deadline=2026-12-18, CARD -> phí lưu kho 33.000, 0 điểm)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/14/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CARD\"}'

# 6. Phí lưu kho chạm trần bằng tiền giặt (#15 washFee=40.000, trễ 7 ngày tính ra 60.000 -> thu 40.000, 0 điểm)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/15/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CASH\"}'

# 7. Ca lỗi: lấy đơn chưa giặt xong (#1 RECEIVED -> 409), paymentMethod sai (#3 MOMO -> 400), lostWeightKg >= weightKg (#3 -> 400)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/1/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CASH\"}'
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/3/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"MOMO\"}'
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/3/pickup" -H "Content-Type: application/json" -d '{\"paymentMethod\":\"CASH\",\"lostWeightKg\":6}'

# 8. Đồ thất lạc một phần theo quyết định (#3 READY, WASH_FOLD 20k/kg, 6kg, deadline=2026-12-24, lostWeightKg=2 -> storageFee 0, bồi thường 80.000, +8 điểm)
'{"paymentMethod":"CASH","lostWeightKg":2,"lossNote":"That lac 2kg ao so mi"}' | curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/3/pickup" -H "Content-Type: application/json" --data-binary "@-"

# 9. Đơn đã PICKED_UP (#12) không giặt xong, không dời lịch được nữa (-> 409)
curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/12/ready"
'{"newWashDate":"2026-12-25"}' | curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders/12/reschedule" -H "Content-Type: application/json" --data-binary "@-"

# 10. Kiểm tra chức năng có sẵn (tạo đơn vừa đúng sức chứa 27+3=30 -> 201, vượt sức chứa +1 -> 409)
'{"customerId":1,"serviceType":"WASH_FOLD","weightKg":3,"washDate":"2026-12-27"}' | curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders" -H "Content-Type: application/json" --data-binary "@-"
'{"customerId":1,"serviceType":"WASH_FOLD","weightKg":1,"washDate":"2026-12-27"}' | curl.exe -s -w "`nHTTP %{http_code}`n" -X POST "http://localhost:8080/api/orders" -H "Content-Type: application/json" --data-binary "@-"
```

```text
=== 4.3.1 Customer report (2026-12-10 to 2026-12-21) ===
{"from":"2026-12-10","to":"2026-12-21","customers":[{"customerId":1,"customerName":"Nguyen Thi Lan","pickedUpOrders":1,"lateOrders":0,"totalAmount":150000},{"customerId":2,"customerName":"Tran Van Hung","pickedUpOrders":1,"lateOrders":1,"totalAmount":81000},{"customerId":5,"customerName":"Vo Thu Trang","pickedUpOrders":2,"lateOrders":0,"totalAmount":270000},{"customerId":6,"customerName":"Dang Gia Bao","pickedUpOrders":1,"lateOrders":1,"totalAmount":213000}]}
HTTP 200
=== 4.3.2 Customer report invalid params (from > to -> 400) ===
{"error":"from must not be after to"}
HTTP 400
=== 4.3.3 Customer report missing param (missing to -> 400) ===
{"error":"to must be a valid YYYY-MM-DD date"}
HTTP 400
=== 4.3.4 Pickup on-time (#12, deadline=2026-12-22, CARD -> storageFee 0, +14 points, cust #6: 60->74) ===
{"order":{"id":12,"customer":{"id":6,"name":"Dang Gia Bao","points":74},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":7,"washDate":"2026-12-20","washFee":140000,"status":"PICKED_UP","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-22","storageFee":0,"pointsEarned":14,"pickedUpDate":"2026-12-22","paymentMethod":"CARD","lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200
=== 4.3.5 Pickup late 2 days (#13, deadline=2026-12-20, CASH -> storageFee 15000, 0 points) ===
{"order":{"id":13,"customer":{"id":1,"name":"Nguyen Thi Lan","points":40},"serviceType":{"id":2,"code":"DRY_CLEAN","name":"Dry Clean","pricePerKg":45000,"dailyCapacityKg":12},"weightKg":3,"washDate":"2026-12-18","washFee":135000,"status":"PICKED_UP","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-20","storageFee":15000,"pointsEarned":0,"pickedUpDate":"2026-12-22","paymentMethod":"CASH","lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200
=== 4.3.6 Pickup late 4 days (#14, deadline=2026-12-18, CARD -> storageFee 33000, 0 points) ===
{"order":{"id":14,"customer":{"id":2,"name":"Tran Van Hung","points":12},"serviceType":{"id":3,"code":"BEDDING","name":"Bedding","pricePerKg":30000,"dailyCapacityKg":20},"weightKg":6,"washDate":"2026-12-16","washFee":180000,"status":"PICKED_UP","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-18","storageFee":33000,"pointsEarned":0,"pickedUpDate":"2026-12-22","paymentMethod":"CARD","lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200
=== 4.3.7 Pickup storage fee capped (#15, washFee 40000, late 7 days raw 60000 -> capped 40000, 0 points) ===
{"order":{"id":15,"customer":{"id":3,"name":"Le Minh Chau","points":0},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":2,"washDate":"2026-12-13","washFee":40000,"status":"PICKED_UP","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-15","storageFee":40000,"pointsEarned":0,"pickedUpDate":"2026-12-22","paymentMethod":"CASH","lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 200
=== 4.3.8 Pickup non-READY order (#1 RECEIVED -> 409) ===
{"error":"Only READY orders can be picked up"}
HTTP 409
=== 4.3.9 Pickup missing/invalid paymentMethod (#3 -> 400) ===
{"error":"paymentMethod must be CASH or CARD"}
HTTP 400
=== 4.3.10 Pickup partial loss invalid lostWeightKg (#3 weightKg=6, lostWeightKg=6 -> 400) ===
{"error":"lostWeightKg must be between 0 and weightKg - 1 for partial loss"}
HTTP 400
=== 4.3.11 Pickup partial loss valid (#3 READY, WASH_FOLD 20k/kg, 6kg, deadline 12-24, lostWeightKg=2) ===
{"order":{"id":3,"customer":{"id":3,"name":"Le Minh Chau","points":8},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":6,"washDate":"2026-12-21","washFee":120000,"status":"PICKED_UP","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":"2026-12-24","storageFee":0,"pointsEarned":8,"pickedUpDate":"2026-12-22","paymentMethod":"CASH","lostWeightKg":2,"compensationAmount":80000,"lossNote":"That lac 2kg ao so mi"}}
HTTP 200
=== 4.3.12 Post-PICKED_UP cannot markReady or reschedule (#12 -> 409) ===
{"error":"Only RECEIVED orders can be marked ready"}
HTTP 409
{"error":"Only RECEIVED orders can be rescheduled"}
HTTP 409
=== 4.3.13 Existing feature check: create order exact capacity on 2026-12-27 ===
{"order":{"id":23,"customer":{"id":1,"name":"Nguyen Thi Lan","points":40},"serviceType":{"id":1,"code":"WASH_FOLD","name":"Wash and Fold","pricePerKg":20000,"dailyCapacityKg":30},"weightKg":3,"washDate":"2026-12-27","washFee":60000,"status":"RECEIVED","rescheduleCount":0,"rescheduleFee":0,"pickupDeadline":null,"storageFee":0,"pointsEarned":0,"pickedUpDate":null,"paymentMethod":null,"lostWeightKg":0,"compensationAmount":0,"lossNote":null}}
HTTP 201
{"error":"Daily machine capacity of this service is full on that day"}
HTTP 409
```

---

## 5. Phản biện mã agent – mục 4.4 (`sample-agent.diff`)

| STT | Đoạn mã lỗi | Hậu quả khi chạy thật (ví dụ bằng dữ liệu mẫu) | Cách sửa đúng |
|---|---|---|---|
| 1 | `OrderService.markReady` (dòng 260–263 của diff): `long daysUntilWash = ChronoUnit.DAYS.between(order.getWashDate(), today); if (daysUntilWash > 0) { throw new ApiException(HttpStatus.CONFLICT, ...); }` | Đảo ngược hoàn toàn điều kiện ngày giặt vì `ChronoUnit.DAYS.between(washDate, today)` tính `today - washDate`. Khi đơn đã qua ngày giặt (hợp lệ), giá trị `> 0` lại bị chặn lỗi `409`; khi đơn chưa tới ngày giặt (phải chặn), giá trị `< 0` lại cho chuyển sang `READY`. **VD (`TODAY = 2026-12-22`):** Đơn #3 (`RECEIVED`, `washDate = 2026-12-21`) cho ra `daysUntilWash = +1 > 0` nên bị chặn `409` dù đúng luật phải được giặt xong; ngược lại đơn #2 (`RECEIVED`, `washDate = 2026-12-24`) cho ra `-2 <= 0` nên lại được chuyển sang `READY` dù chưa tới ngày giặt. | Đổi điều kiện thành `if (order.getWashDate().isAfter(today))` (chỉ chặn `409` khi ngày giặt ở sau `today`, cho phép khi `washDate <= today`). |
| 2 | `OrderService.rescheduleOrder` (dòng 270–290 của diff): thiếu hoàn toàn kiểm tra `order.getStatus() != OrderStatus.RECEIVED`. | Cho phép dời lịch các đơn không ở trạng thái `RECEIVED` (đặc biệt là đơn `CANCELLED` có ngày giặt ở tương lai) thay vì chặn và trả về `409`. **VD (`TODAY = 2026-12-22`):** Đơn #10 có `status = CANCELLED`, `washDate = 2026-12-25`, `DRY_CLEAN` 5 kg, `rescheduleCount = 0`. Gọi `POST /api/orders/10/reschedule` với `newWashDate = "2026-12-26"` sẽ vượt qua mọi kiểm tra ngày/số lần/sức chứa, cập nhật `washDate = 2026-12-26`, tăng `rescheduleCount = 1`, cộng `rescheduleFee = 6000` và ghi bản ghi vào `reschedule_logs` dù đơn đã bị huỷ. | Ngay sau `LaundryOrder order = findOrder(orderId);`, bổ sung kiểm tra: `if (order.getStatus() != OrderStatus.RECEIVED) { throw new ApiException(HttpStatus.CONFLICT, "Only RECEIVED orders can be rescheduled"); }`. |
| 3 | `OrderService.rescheduleOrder` (dòng 292–295 của diff): `int fee = LOW_DAILY_HOLDING_FEE * movedDays; if (movedDays > LOW_FEE_DAYS) { fee += HIGH_DAILY_HOLDING_FEE * (movedDays - LOW_FEE_DAYS); }` | Tính trùng phí `6.000` VND của ngày đầu cho cả các ngày từ ngày thứ 2 trở đi rồi cộng thêm `9.000` VND mỗi ngày, khiến mỗi ngày từ ngày thứ 2 bị thu `15.000` VND thay vì `9.000` VND. **VD:** Đơn #5 (`RECEIVED`, `WASH_FOLD`, 4 kg, `washDate = 2026-12-25`) dời 3 ngày sang `2026-12-28`: phí đúng là `6.000 + 2 × 9.000 = 24.000` VND, nhưng đoạn mã lỗi tính `6.000 × 3 + 9.000 × 2 = 36.000` VND (thu thừa `12.000` VND và lưu sai vào cả `laundry_orders.reschedule_fee` lẫn `reschedule_logs.fee`). | Sửa công thức phí giữ đồ thành: ngày đầu `6.000`, mỗi ngày tiếp theo `9.000`: `int fee = LOW_DAILY_HOLDING_FEE + HIGH_DAILY_HOLDING_FEE * (movedDays - 1);` (với `movedDays >= 1`). |

---

## 6. Git, phạm vi sửa và build (mục 4.5)

Dán kết quả `git log --oneline`, `git diff --stat <commit đầu> HEAD`, `git status` và `npm run build` (trong `frontend/`). Ghi 1–2 câu nhận xét: có tệp nào bị sửa ngoài phạm vi không.

```text
$ git log --oneline
5356d86 style(frontend): move create, report, and catalog panels into modals for compact single-screen layout
fcdf502 docs(submission): refresh git summary and build output after UI redesign
8a15a35 style(frontend): redesign dashboard layout, modals, and responsive UI
4276457 chore: ignore root IntelliJ .idea directory
6e51218 docs(submission): update exact git log and diff stat
7787170 docs(submission): add sample-agent.diff review and real test evidence
5e4c0de feat(pickup-report): implement pickup, partial loss rule, loyalty points, and customer report (4.3)
0f3cab9 feat(reschedule): implement order rescheduling with fee and MySQL history (4.2)
65f64ab feat(orders): fix order filters, add serviceType filter, and mark ready (4.1)
7b2e48c docs: add project conventions, specification, and implementation plan
9bebbd6 chore: initial unmodified starter-kit

$ git diff --stat 9bebbd6 HEAD
 .gitignore                                         |    2 +
 docs/CONVENTIONS.md                                |   48 +
 docs/PLAN.md                                       |   88 ++
 docs/SPECIFICATION.md                              |  213 ++++
 .../com/laundrygo/controller/OrderController.java  |   35 +-
 .../com/laundrygo/controller/ReportController.java |   25 +
 .../java/com/laundrygo/dto/CustomerReportRow.java  |   28 +
 .../java/com/laundrygo/dto/PickupOrderRequest.java |   16 +
 .../java/com/laundrygo/dto/RescheduleOrderRequest.java | 8 +
 .../java/com/laundrygo/model/LaundryOrder.java     |   25 +
 .../java/com/laundrygo/model/PaymentMethod.java    |   6 +
 .../java/com/laundrygo/model/RescheduleLog.java    |   51 +
 .../repository/LaundryOrderRepository.java         |   2 +
 .../repository/RescheduleLogRepository.java        |   9 +
 .../java/com/laundrygo/service/OrderService.java   |  237 ++++-
 laundrygo-orders/frontend/index.html               |    2 +-
 laundrygo-orders/frontend/src/App.jsx              | 1132 ++++++++++++++++++--
 laundrygo-orders/frontend/src/api/ordersApi.js     |   27 +-
 laundrygo-orders/frontend/src/styles.css           |  828 +++++++++++++-
 submission.md                                      |  275 ++++-
 20 files changed, 2922 insertions(+), 135 deletions(-)

$ .\gradlew.bat test --no-daemon (trong laundrygo-orders/backend/)
BUILD SUCCESSFUL in 10s

$ npm run build (trong laundrygo-orders/frontend/)
> laundrygo-frontend@1.0.0 build
> vite build

vite v5.4.21 building for production...
✓ 32 modules transformed.
dist/index.html                   0.42 kB │ gzip:  0.31 kB
dist/assets/index-CrEnJv9S.css   11.19 kB │ gzip:  2.85 kB
dist/assets/index-Jmp7SCTG.js   169.62 kB │ gzip: 52.13 kB
✓ built in 733ms

$ git status
On branch master
nothing to commit, working tree clean

Nhận xét phạm vi sửa: Không có tệp nào bị sửa ngoài phạm vi. Tệp `sample-agent.diff` và `database/init.sql` được giữ nguyên 100%, không commit `.env`, `backend/build/`, `backend/.gradle/`, `frontend/node_modules/` hay `frontend/dist/`.
```
