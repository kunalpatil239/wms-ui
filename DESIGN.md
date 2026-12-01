# System Design & Engineering Decisions (`DESIGN.md`)

## 1. Brief Interpretation & System Scope

The system models a **5×5 warehouse floor (`A1`–`E5`)** with two distinct cell semantics:

- **`A1` (Transient Transfer Point):** Where pallets enter on Load and exit on Unload. `A1` cannot store inventory, carries no capacity slot, and needs no separate tray-clear operation.
- **Storage Locations (`24` slots: all cells in `A–E × 1–5` except `A1`):** Each slot holds **at most one active pallet** (`capacity = 24`). All occupancy metrics, utilization percentages, and 7-day charts are computed strictly out of `24`.

```mermaid
flowchart LR
  UI["wms-ui (React 19 + TS + TanStack Query, 2s poll)"] -->|HTTPS + Authorization: Token| API["wms-api (Django 5.2 LTS + DRF 3.18)"]
  API -->|transaction.atomic + BEGIN IMMEDIATE| DB[("SQLite (SQLITE_PATH / PA Persistent Disk)")]
  API -->|Replay UTC StockMovements| Chart["7-Day Chart (T-6..Today)"]
```

---

## 2. Data Model & Integrity Invariants

```mermaid
erDiagram
  User ||--o{ Pallet : "loaded_by / unloaded_by"
  User ||--o{ StockMovement : "performed_by"
  StorageLocation ||--o| Pallet : "current_pallet (OneToOne)"
  Pallet ||--o{ StockMovement : "movements"
```

### Key Tables & Database Constraints

1. **`users.User` (Custom `AUTH_USER_MODEL`):**
   - Fields: `role` (`admin` | `auditor` | `technician`), `is_protected_demo` (`BooleanField`), `is_active`.
   - `CustomUserManager.create_superuser` defaults `role="admin"` so superusers align with application RBAC.
2. **`warehouse.StorageLocation`:**
   - Seeded by `manage.py seed_demo` with 25 rows (`A1`..`E5`), `is_transfer_point=True` solely for `A1`, unique `(column, row)`, and `CheckConstraint` restricting `A–E` and `1–5`.
3. **`warehouse.Pallet`:**
   - Separates active placement from historical records via `status` (`IN_STOCK` | `UNLOADED`) and `location = OneToOneField(StorageLocation, null=True, blank=True, on_delete=PROTECT)`.
   - **Ghost-stock prevention:** `CheckConstraint` enforces `(status='IN_STOCK' AND location IS NOT NULL) OR (status='UNLOADED' AND location IS NULL)`.
   - **Active-stock uniqueness & reuse:** Conditional `UniqueConstraint`s on `pallet_number` and `barcode` apply only where `status='IN_STOCK'`, preventing duplicate active stock while allowing physical pallets/barcodes to re-enter the warehouse after being unloaded.
   - **Quantity bounds:** `CheckConstraint(quantity >= 1)` paired with DRF serializer `min_value=1, max_value=1_000_000` (preventing SQLite 64-bit integer `OverflowError` crashes on oversized inputs).
4. **`warehouse.StockMovement` (Append-only Audit Log):**
   - Captures `movement_type` (`LOAD` | `UNLOAD`), `occurred_at` (indexed UTC timestamp), `performed_by`, `pallet` FK, snapshot fields (`pallet_number`, `barcode`, `item_name`, `quantity`, `location_code`).
5. **`warehouse.Shuttle`:**
   - DB-backed single shuttle (`SHUTTLE-01`, `IDLE`, `88%`) with `battery_percentage <= 100` constraint. Load/Unload operations remain decoupled from shuttle battery simulation as specified.

---

## 3. API Surface & RBAC Matrix

| Method & Path                     | Access Rule                                             | Purpose                                                     |
| --------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------- |
| `GET /health/`                    | Unauthenticated (`AllowAny`, no auth classes)           | DB readiness check (`200 {"status": "ok"}` or `503`)        |
| `POST /api/auth/login/`           | Unauthenticated (`20/min` throttle when `WMS_HOSTED=1`) | Validates active user, returns `{token, user}`              |
| `POST /api/auth/logout/`          | Authenticated (any role)                                | Client-side token discard ack (`200`; keeps server token)   |
| `GET /api/auth/me/`               | Authenticated (any role)                                | Returns current user profile & role                         |
| `GET / POST /api/users/`          | Admin only (`403` otherwise)                            | List users; create `auditor` or `technician`                |
| `PATCH / DELETE /api/users/<id>/` | Admin only (`403` on demo or non-admin)                 | Assign role, reset password, deactivate (`is_active=False`) |
| `GET /api/warehouse/map/`         | Authenticated (any role)                                | Returns `capacity: 24`, counts, and 25 grid cells + pallets |
| `POST /api/warehouse/load/`       | Technician or Admin (`403` Auditor)                     | Atomic Load into free non-`A1` slot (`201`)                 |
| `POST /api/warehouse/unload/`     | Technician or Admin (`403` Auditor)                     | ABA-safe Unload via `expected_pallet_id` (`200`)            |
| `GET /api/shuttle/`               | Authenticated (any role)                                | Returns DB-backed shuttle identifier, status, battery %     |
| `GET /api/dashboard/`             | Auditor or Admin (`403` Technician)                     | Returns KPIs, UTC 7-day history, active pallets, movements  |

---

## 4. Concurrency, ABA Safety & Error Semantics

### Load & Unload Race Protection

- **SQLite locking:** Configured with `OPTIONS = {"timeout": 5, "transaction_mode": "IMMEDIATE"}`. Because `select_for_update()` is a no-op on SQLite, `BEGIN IMMEDIATE` serializes concurrent write transactions cleanly across WSGI/dev threads. SQLite WAL mode is deliberately omitted so PythonAnywhere's network filesystem remains corruption-safe.
- **Double-Load collision:** `OneToOneField` + `transaction.atomic()` guarantees only one active pallet can ever claim a location; concurrent writers receive `409 Conflict` (`code: "location_occupied"`).
- **ABA Stale Unload protection:** `POST /api/warehouse/unload/` requires `expected_pallet_id`. If Technician A unloads Pallet 1 from `B2` and Technician B loads Pallet 2 into `B2` before Technician C's stale UI clicks Unload, the backend verifies `pallet.id == expected_pallet_id`, rejects with `409 Conflict` (`code: "stale_occupant"`), and leaves Pallet 2 untouched. The UI closes the stale dialog, shows the conflict banner, and refetches the map.
- **Global DRF exception handler (`config/exceptions.py`):** Maps uncaught `OperationalError` to `503 Service Unavailable` (`Retry-After: 1`, `code: "db_busy"`) and `IntegrityError` to `409 Conflict` (`code: "integrity_conflict"`), preventing raw 500 tracebacks under lock contention.

### Validation & Machine-Readable Error Codes

- All `A1` Load/Unload attempts and invalid coordinates (`Z9`, etc.) fail on the backend with `400 Bad Request` (`transfer_point_forbidden` / `invalid_location`), mirrored by UI selectors excluding `A1`.
- Domain `409` responses carry deterministic `code` values (`location_occupied`, `duplicate_pallet`, `duplicate_barcode`, `location_empty`, `stale_occupant`, `integrity_conflict`) so the React client handles form errors differently from stale-state refetches without parsing prose.

---

## 5. 7-Day Historical Occupancy Chart Semantics

- **Definition of "Past 7 Days":** 7 consecutive **UTC calendar days ending today**: `[T-6, T-5, T-4, T-3, T-2, T-1, Today (live)]` (`TIME_ZONE = "UTC"`, `USE_TZ = True`).
- **How Daily Values Are Defined & Related to Live State:**
  - Rather than storing static daily snapshot rows (which drift out of sync with live operations), daily occupancy is computed by **replaying `StockMovement` events** up to `23:59:59.999999 UTC` for each completed day `T-6..T-1`.
  - **`Today`** displays the current live `IN_STOCK` pallet count (`occupied_count`) passed directly from the same dashboard query so the KPI card and chart's final bar always match identically (`occupied + free === 24` on every day).
  - `seed_demo` seeds deterministic **pre-`T-6` baseline loads (`T-8`)** followed by `T-6..T-1` `LOAD`/`UNLOAD` events ending at the initial 10 active pallets, so `T-6` starts populated and matches live stock seamlessly.
  - **Hosted window note:** Because `seed_demo` anchors sample events relative to the UTC date of initial seeding (and avoids re-creating history on re-runs), after ~7 days on a hosted demo without live stock operations, earlier seeded variation slides out of the 7-day window and the chart shows the live steady-state count across all 7 days (updating immediately whenever any user Loads/Unloads).

---

## 6. Authentication, RBAC & User Administration Safeguards

- **Backend & UI RBAC Matrix:** Enforced via DRF permission classes (`IsAdminRole`, `IsTechnicianOrAdmin`, `IsAuditorOrAdmin`) on every endpoint and reflected in React navigation/route guards. Unauthenticated calls return `401`; unauthorized roles return `403`.
- **DRF `TokenAuthentication` (`Authorization: Token <key>`) vs. Cookies:**
  - Chosen over cross-origin session cookies to avoid third-party `SameSite` cookie blocking across separate Vercel (`wms-ui`) and PythonAnywhere (`wms-api`) domains. `SessionAuthentication` is disabled in DRF defaults to avoid CSRF mismatches.
  - **Trade-off:** Tokens stored in `localStorage` simplify cross-origin SPA requests at the cost of higher XSS exposure (mitigated by strict React escaping, zero `dangerouslySetInnerHTML`, and HTTPS in production).
- **Multi-Session Logout vs. Immediate Revocation & Rate Limiting:**
  - DRF `authtoken` maintains one token per user. `POST /api/auth/logout/` leaves the server token intact while the client discards its local copy so one reviewer or Playwright context logging out of `demo_admin` does not kick out concurrent sessions.
  - Conversely, **deactivating a user (`is_active=False`) or resetting a password** immediately deletes `Token.objects.filter(user=user)` inside `transaction.atomic()`, triggering `401` on the user's next API call/poll (within 2s) and redirecting them to `/login`.
  - When `WMS_HOSTED=1`, `LoginView` applies DRF's `20/min` `ScopedRateThrottle` with `NUM_PROXIES = 1` (accurate client IP behind the single WSGI proxy, backed by Django's default `LocMemCache` on the single PythonAnywhere worker) and restricts DRF renderers to `JSONRenderer`.
- **Admin Boundaries & Demo Account Protection:**
  - Per brief role wording, Admin user creation and role updates assign `auditor` or `technician` only (`400` if `admin` is requested).
  - Self-deactivation, self-role-change (`400`), and deactivating/demoting the last active Admin (`409` serialized inside `transaction.atomic()`) are blocked.
  - Seeded evaluation/demo accounts carry `is_protected_demo=True`, blocking edits/deactivation (`403` in API, disabled in UI) so shared reviewers cannot lock out hosted `demo_*` accounts while keeping full user management functional for all created users.
  - Access removal uses soft deactivation (`is_active=False`) to preserve `StockMovement` foreign keys.

---

## 7. Real-Time Sync, Accessibility & Responsive UI

- **<5s Cross-Session Sync:** TanStack Query polls `/api/warehouse/map/`, `/api/shuttle/`, and `/api/dashboard/` every **`2000ms`** while the browser tab is visible (`refetchIntervalInBackground: false`), refetches on window focus and mutations, and stops immediately on `401` (skipping `/api/auth/login/` so invalid logins display inline errors).
- **Resilient Polling UX:** Background poll/refetch failures never blank out already-loaded map/dashboard/shuttle/users state (displaying a non-blocking warning banner instead); Load form state is isolated in local dialog state; if a destination becomes occupied mid-dialog, the `<select>` displays `<code> (now occupied)` disabled rather than silently submitting another slot; if an inspected pallet is unloaded remotely, the inspector shows an inline remote-unload notice.
- **Accessibility & Mobile (`375px`):** Global high-contrast `:focus-visible` outlines, `"Skip to main content"` link, `<main>` landmarks on all views, native `<button>` grid cells with `aria-label`, `aria-pressed`, green/red/sky color coding, **plus visible text badges (`FREE`, `OCCUPIED`/`OCC`, `TRANSFER`/`XFER`) and Lucide icons**. Modals use native `<dialog>` with `onCancel` suppression during pending mutations and focus restoration (falling back to `#main-content` when a trigger unmounts). Dashboard tables use `scope="col"` and `aria-sort`; the 7-day chart uses `#047857` Free-bar/legend contrast, `accessibilityLayer={false}` inside `role="img"`, and an `.sr-only` data summary.

---

## 8. Trade-offs, Deferred Work & Production Scaling Path

- **Trade-offs Accepted:**
  - _Polling (`2s`) vs. WebSockets:_ Polling works over standard WSGI (`runserver --noreload` locally, PythonAnywhere uWSGI hosted) with zero ASGI/Redis infrastructure and meets the `<5s` SLA comfortably.
  - _Single SQLite engine everywhere:_ Using SQLite on PythonAnywhere's persistent filesystem eliminates local-vs-hosted SQL behavior drift (`SELECT FOR UPDATE` vs. `BEGIN IMMEDIATE`, `LIKE` collation) within free-tier constraints, at the cost of single-writer concurrency.
  - _Pre-window SQL aggregate + 6-day movement replay:_ Computing pre-window occupancy with a SQL `Count` aggregate and replaying only `T-6..T-1` `StockMovement` rows in Python is instant at take-home scale (~20–5,000 rows); at high volume it would be replaced with incremental daily rollups or materialized end-of-day snapshots.
- **Deferred Work:** Moving to managed PostgreSQL + row-level `select_for_update()` for multi-worker API scaling; multi-token expiring JWT/session architecture (per-device logout); WebSockets/SSE push updates; automated nightly EOD rollup worker; multi-shuttle dispatch queue.
