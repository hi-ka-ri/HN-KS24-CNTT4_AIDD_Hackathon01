# LaundryGo Implementation Plan

Each step is small, scoped to one milestone, and has explicit verification steps before moving to the next commit.

## Step 1: Baseline Git Repository & Preparation Docs
- **Scope**:
  - Commit #1: Clean initial commit of unmodified `starter-kit/` (verifying `.env`, `backend/.gradle/`, `backend/build/`, `frontend/node_modules/` are ignored).
  - Commit #2: Add `docs/CONVENTIONS.md`, `docs/SPECIFICATION.md`, and `docs/PLAN.md`.
- **Verification**:
  - `git log --oneline` shows clean baseline commit first.
  - `git ls-files` contains zero `.env` or build/dependency files.
  - All 3 docs cover conventions, edge cases, out-of-scope items, self-decided partial-loss rule, and step-by-step verification.

## Step 2: Section 4.1 — Fix Order Filtering, Add Service Type Filter & Mark Ready
- **Backend changes**:
  - Update `OrderController.listOrders` and `OrderService.listOrders` to validate `status`, `serviceType`, and `washDate` (returning `400` on invalid values) and combine all filters.
  - Add `POST /api/orders/{id}/ready` (`OrderController.markReady` + `OrderService.markReady`) checking `404` (not found), `409` (status != `RECEIVED` or `washDate > TODAY`), setting `status = READY` and `pickupDeadline = TODAY + 2`.
- **Frontend changes**:
  - Add `serviceType` filter param to `ordersApi.js` and `markOrderReady(id)`.
  - Add service type dropdown in filter bar and "Giặt xong" button for `RECEIVED` rows in `App.jsx`.
- **Verification**:
  - Backend compiles cleanly (`.\gradlew.bat compileJava`).
  - Real API checks against fresh `init.sql`:
    - `GET /api/orders?status=DONE` -> `400`
    - `GET /api/orders?washDate=2026-13-01` -> `400`
    - `GET /api/orders?serviceType=INVALID` -> `400`
    - `GET /api/orders?serviceType=WASH_FOLD&status=RECEIVED` -> `200` with matching orders
    - `POST /api/orders/3/ready` -> `200`, `status = READY`, `pickupDeadline = 2026-12-24`
    - `POST /api/orders/2/ready` (`washDate = 2026-12-24 > TODAY`) -> `409`
    - `POST /api/orders/12/ready` (already `READY`) -> `409`
    - `POST /api/orders/999/ready` -> `404`
  - Commit #3.

## Step 3: Section 4.2 — Order Rescheduling with Fee & Persistent MySQL History
- **Backend changes**:
  - Add `RescheduleLog` entity (`reschedule_logs` table) and `RescheduleLogRepository`.
  - Add `RescheduleOrderRequest` DTO.
  - Add shared `calculateHoldingFee(int days)` helper (`6000 + (days - 1) * 9000` for `days >= 1`, `0` otherwise).
  - Add `POST /api/orders/{id}/reschedule`, `GET /api/orders/{id}`, and `GET /api/orders/{id}/reschedules`.
  - Enforce validation order: `404` (missing) -> `409` (status != `RECEIVED`) -> `400` (invalid `newWashDate`, `<= oldWashDate`, `> 5` days) -> `409` (`oldWashDate <= TODAY`, `rescheduleCount >= 2`, capacity exceeded).
- **Frontend changes**:
  - Add `rescheduleOrder(id, newWashDate)` and `fetchOrderDetail(id)` in `ordersApi.js`.
  - Add "Dời lịch" button + modal/panel and "Lịch sử" history viewer in `App.jsx`.
- **Verification**:
  - Real API checks against fresh `init.sql`:
    - Reschedule 1 day (e.g. #4 `12-23 -> 12-24`): `200`, `fee = 6000`, log persisted in MySQL.
    - Reschedule 3 days (e.g. #5 `12-25 -> 12-28`): `200`, `fee = 24000`, log persisted.
    - Exceed capacity (e.g. #5 4kg to `12-27` where `WASH_FOLD` already has `27kg / 30kg`): `409`, `washDate` unchanged.
    - Exact capacity & CANCELLED ignored (e.g. #2 `DRY_CLEAN` 3kg to `12-25` where #10 5kg is CANCELLED and #11 6kg is RECEIVED -> `6 + 3 = 9 <= 12`, or 3kg to `12-27` `WASH_FOLD` `27 + 3 = 30 <= 30`): `200`.
    - 3rd reschedule (#6 already at `rescheduleCount = 2`): `409`.
    - `washDate == TODAY` (#1): `409`.
    - `CANCELLED` order (#10): `409`.
    - Invalid date / `<= oldWashDate` / `> 5` days: `400`.
    - Reload order history via `GET /api/orders/{id}` and verify persistence.
  - Commit #4.

## Step 4: Section 4.3 — Customer Pickup, Loyalty Points, Partial Loss & Customer Report
- **Backend changes**:
  - Add `PaymentMethod` enum (`CASH`, `CARD`).
  - Add `paymentMethod`, `lostWeightKg`, `compensationAmount`, `lossNote` fields to `LaundryOrder` with safe defaults/nullability for `ddl-auto=update`.
  - Add `PickupOrderRequest` and `CustomerReportRow` DTOs.
  - Add `POST /api/orders/{id}/pickup` implementing late days, capped storage fee, loyalty points, customer points update, and partial-loss rule.
  - Add `GET /api/reports/customers?from=...&to=...` (`ReportController` + `OrderService.getCustomerReport`).
- **Frontend changes**:
  - Add `pickupOrder(id, payload)` and `fetchCustomerReport(from, to)` in `ordersApi.js`.
  - Add "Lấy đồ" modal (required `paymentMethod` + optional partial-loss fields), display customer points and order fees/compensation, and add "Báo cáo theo khách" card with date range inputs and table.
- **Verification**:
  - Real API checks against fresh `init.sql`:
    - On-time pickup (#12, `pickupDeadline = 2026-12-22`, `CARD`): `storageFee = 0`, `pointsEarned = 14`, customer #6 points `60 -> 74`.
    - Late 2 days (#13, `pickupDeadline = 2026-12-20`, `CASH`): `storageFee = 15000`, `pointsEarned = 0`.
    - Late 4 days (#14, `pickupDeadline = 2026-12-18`, `CARD`): `storageFee = 33000`, `pointsEarned = 0`.
    - Storage fee cap (#15, `washFee = 40000`, late 7 days -> raw `60000`, capped at `40000`).
    - Missing/invalid `paymentMethod` -> `400`; non-`READY` order -> `409`; missing order -> `404`.
    - Post-`PICKED_UP` `/ready` and `/reschedule` -> `409`.
    - Partial-loss pickup (e.g. #12 with `lostWeightKg = 2`) -> `storageFee = 0`, `compensationAmount = 80000`, `pointsEarned = 10`, invalid `lostWeightKg` -> `400`.
    - Customer report `from=2026-12-10&to=2026-12-21` -> 4 exact rows (Customer 1: 1/0/150000, Customer 2: 1/1/81000, Customer 5: 2/0/270000, Customer 6: 1/1/213000).
    - Invalid report params (missing `from`/`to`, bad date, `from > to`) -> `400`.
  - Commit #5.

## Step 5: Full-Stack Verification, `sample-agent.diff` Review & Submission
- **Scope**:
  - Run `npm run build` in `frontend/` and verify zero errors.
  - Run full end-to-end verification on fresh `init.sql` (Backend + MySQL + React UI + browser check).
  - Verify existing starter-kit features (create order, capacity check, status filter) remain intact.
  - Fill in `submission.md` completely: preparation doc paths, real command inputs/outputs for 4.1–4.3, 3-bug analysis table for `sample-agent.diff` (4.4), and `git log`, `git diff --stat`, `git status`, `npm run build` outputs.
  - Commit #6 (`docs(submission): complete review and real verification evidence`).
- **Verification**:
  - `git status` clean; `sample-agent.diff` and `init.sql` unmodified; `.env` and build folders untracked.
