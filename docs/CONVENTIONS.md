# LaundryGo Project Conventions (Agent Rules)

These conventions govern all backend, database, frontend, and Git changes in the `laundrygo-orders` repository. Every rule below is concrete and directly verifiable.

## 1. Architecture & Stack Boundaries
- **Backend**: Java 17 + Spring Boot 3.3.5 + Spring Data JPA + MySQL 8 (`laundrygo-orders/backend/`), built and run via `./gradlew` / `.\gradlew.bat`.
- **Frontend**: React 18 + Vite 5 (`laundrygo-orders/frontend/`), built via `npm run build` with zero errors.
- **Layering in Backend**:
  - `controller/`: HTTP routing, request/query param binding, HTTP status codes only. No business rules or SQL queries in controllers.
  - `service/`: All validation, business rules, fee/point/report calculations, and `@Transactional` boundaries.
  - `repository/`: Spring Data JPA interfaces only.
  - `model/`: JPA entities and enums mapped to MySQL tables.
  - `dto/`: Request/response transfer objects.
  - `exception/`: `ApiException` + `GlobalExceptionHandler`.

## 2. Naming & Code Hygiene
- Every new file, class, enum, variable, method, table, and database column MUST use meaningful English names.
  - Java classes/enums: `PascalCase` (e.g., `RescheduleLog`, `PaymentMethod`, `CustomerReportRow`).
  - Java fields/methods & JSON keys: `camelCase` (e.g., `newWashDate`, `paymentMethod`, `lostWeightKg`).
  - MySQL tables/columns: `snake_case` (e.g., `reschedule_logs`, `payment_method`, `compensation_amount`).
- Never hardcode sample data IDs, customer names, service prices, machine capacities, dates, or fees specific to `init.sql`. Always read prices/capacities from `service_types`, customers from `customers`, and system date from `OrderService.getToday()` (`LAUNDRYGO_TODAY`).

## 3. System Date, Money & Error Contract
- **System date (`TODAY`)**: Always read via `orderService.getToday()` (backed by `LAUNDRYGO_TODAY` in `.env`, default `2026-12-22`). Never call `LocalDate.now()`. Never edit `LAUNDRYGO_TODAY` in `.env` or `.env.example`.
- **Strict date validation**: Parse all date inputs (`washDate`, `newWashDate`, `from`, `to`) with `parseStrictDate` (`^\d{4}-\d{2}-\d{2}$` + real calendar date via `LocalDate.parse`). Invalid dates MUST return HTTP `400`, never `500`.
- **Money & points**: All monetary amounts (VND) and loyalty points are integer (`int`). Never use `float`/`double` for money or points.
- **Error response format**: Every expected validation/business error throws `ApiException` and returns JSON `{ "error": "<clear message>" }` with:
  - `400 Bad Request`: Missing/malformed input, invalid enum/date, out-of-range values, invalid date interval (`from > to`, `newWashDate <= washDate`, `movedDays > 5`).
  - `404 Not Found`: Order, customer, or service type does not exist.
  - `409 Conflict`: Status transition violation, wash date rule violation (`washDate > TODAY` on ready, `washDate <= TODAY` on reschedule), reschedule limit exceeded (`>= 2`), or machine capacity exceeded.

## 4. Database & Schema Compatibility
- **Never edit `laundrygo-orders/database/init.sql`**. The grader runs the backend against both the original `init.sql` and alternate datasets sharing the same base schema.
- Rely on JPA entities + `spring.jpa.hibernate.ddl-auto=update` so new tables (`reschedule_logs`) and new columns on `laundry_orders` (`payment_method`, `lost_weight_kg`, `compensation_amount`, `loss_note`) are automatically created at startup without breaking existing rows.
- All new columns added to `laundry_orders` MUST either be nullable or specify an explicit SQL `DEFAULT` (`columnDefinition`) so MySQL `ALTER TABLE` succeeds cleanly on pre-populated rows from `init.sql`.

## 5. Protected Files & Git Discipline
- **Do NOT modify `sample-agent.diff`** under any circumstances.
- **Never commit secrets or build artifacts**: `.env`, `backend/build/`, `backend/.gradle/`, `frontend/node_modules/`, `frontend/dist/`.
- Keep commits small, scoped, and chronological:
  1. Initial unmodified `starter-kit`
  2. Preparation docs (`docs/CONVENTIONS.md`, `docs/SPECIFICATION.md`, `docs/PLAN.md`)
  3. Feature commits per milestone (4.1, 4.2, 4.3)
  4. Submission evidence & code review (`submission.md`)
- Before finalizing any milestone:
  - Backend compiles and runs against a fresh `init.sql` database.
  - Frontend builds cleanly with `npm run build` and has no console errors in the browser.
  - `git status` is clean and `git diff --stat` confirms no out-of-scope edits.
