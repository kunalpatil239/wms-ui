# AI Usage & Attribution (`AI_USAGE.md`)

## 1. AI Tools & Workflow

- **AI Assistant:** Google Antigravity CLI (interactive planning/implementation assistant paired with independent milestone and final audits run via `claude-opus-5-5-high` and `gemini-4-neon-high`).
- **How AI Was Used:**
  - Decomposing the take-home specification into a structured specification and architecture plan before writing application code.
  - Generating initial scaffolding and feature implementations for `wms-api` (Django REST Framework) and `wms-ui` (React + TypeScript + Vite + Tailwind + Playwright).
  - Running independent milestone reviews after each milestone to catch harness, concurrency, accessibility, and responsive layout defects early.
  - Drafting concise documentation aligned with the verified implementation.

## 2. Verification & Concrete Corrections Made

All AI-generated code and assumptions were checked empirically against running servers, database probes, static analyzers, and browser tests rather than accepted at face value:

1. **Python Version Compatibility:** Switched from the initial Django `6.1.3` proposal to **`Django==5.2.19` LTS** (`Python >= 3.10`) and verified the complete `APITestCase` suite against both **Python `3.10`** (using runtime-only `requirements.txt`) and **Python `3.13`**.
2. **Database, Hosted Settings & Seeding Invariants:**
   - Caught and fixed "ghost stock" (`IN_STOCK` pallet with `location=NULL`) via a DB `CheckConstraint` + `on_delete=PROTECT`, and updated `seed_demo` to deactivate stale `is_protected_demo` accounts when `EVAL_*` usernames change.
   - Forced `DEBUG = False` unconditionally when `WMS_HOSTED=1` so copying `.env.example` into production cannot leave debug mode active.
3. **Concurrency, Overflow & Multi-Session Safety:**
   - Added `max_value=1_000_000` on pallet quantity to prevent SQLite `OverflowError` 500s on oversized integers.
   - Moved `_other_active_admins_exist` inside `transaction.atomic()` (`BEGIN IMMEDIATE`) and added a global DRF handler mapping `OperationalError` → `503 Retry-After` and `IntegrityError` → `409`.
   - Kept `POST /api/auth/logout/` client-side only because DRF `authtoken` stores one token per user (preventing shared demo sessions from kicking each other out), while still deleting tokens on password reset or deactivation.
   - Removed unused `drf-spectacular` (`/api/schema/`) once final audits showed schema endpoints were unauthenticated and unnecessary for the brief.
4. **UI Edge Cases, Bundle Splitting & Accessibility Hardening:**
   - Fixed `<dialog>` `onCancel` handling during pending mutations and added trigger focus restoration (`#main-content` fallback on unmount).
   - Added responsive mobile badges (`OCC` / `XFER` below `sm`), row labels (`1`–`5`), `aria-live` inspector scroll-into-view, non-blanking background poll/refetch error banners, stale Load dropdown option locking, and closing/refreshing on ABA `stale_occupant` `409` conflicts.
   - Code-split `DashboardPage` (Recharts) via `React.lazy`, added global `:focus-visible` outlines, skip link, `<main>` landmarks, `scope="col"`/`aria-sort`, high-contrast `#047857` Free-bar/legend colors, and `accessibilityLayer={false}` inside the chart's `role="img"` wrapper.
5. **Playwright Full-Capacity Reliability:** Fixed `ensureFreeLocations` so multi-cell tests reserve all required free slots before `uiLogin`, and verified `6/6` Playwright tests passing consecutively starting from a `24/24` full warehouse.

## 3. Third-Party Libraries & Attribution

No pre-existing application template or third-party starter project was copied. Standard open-source libraries used:

- **Backend (`wms-api`):** Django (`5.2.19`), Django REST Framework (`3.18.3`), `django-cors-headers` (`4.9.0`), Ruff (`0.17.6`).
- **Frontend (`wms-ui`):** React (`19.3.1`), TypeScript (`7.0.2`), Vite (`8.4.0`), `@vitejs/plugin-react` (`6.3.0`), Tailwind CSS (`4.3.5`), TanStack Query (`5.108.4`), React Router (`8.5.3`), Recharts (`3.11.3`), Zod (`4.6.7`), Lucide React (`1.84.0`), Oxlint (`1.95.0`), Oxfmt (`0.80.0`), Playwright (`1.65.1`).

## 4. Remaining Uncertainty

- **Evaluator runtime environment:** Local verification tested Python `3.10`, Python `3.13`, and Node `24` on Linux `x86_64`. Any evaluator OS/architecture outside Linux `x86_64` relies on npm's `package-lock.json` cross-platform optional binary entries rather than local execution on macOS/ARM64.
- **Hosted deployment checks pending:** Live HTTPS deployment (Vercel + PythonAnywhere) has not been executed yet; after deploying, confirm `GET /health/` over HTTPS behind PythonAnywhere's proxy with `SECURE_SSL_REDIRECT=True` (no redirect loop) and re-seed `demo_*` accounts close to submission so the 7-day sample history remains populated across the review period.
