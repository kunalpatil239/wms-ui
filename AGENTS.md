# AGENTS.md (`wms-ui`)

Repository guide for human contributors and coding agents working on `wms-ui`.

## Stack & Layout

- **Runtime & Stack:** Node.js `>=22.22.2` (`.nvmrc: 24`), `npm` (`package-lock.json` committed), React `19`, TypeScript, Vite `8`, Tailwind CSS v4, TanStack Query, React Router, Recharts, Zod, Oxlint + Oxfmt, Playwright (Chromium).
- **Directories & Files:**
  - `src/App.tsx` — Routes, `RequireAuth` / `RequireRole` guards, and lazy-loaded `DashboardPage`.
  - `src/lib/` — `api.ts` (API fetch helper, `ApiError`, token/session storage, `401` handler), `types.ts`, `format.ts` (`formatUtcTimestamp`).
  - `src/components/` — `Dialog.tsx` (native `<dialog>`), `Layout.tsx` (header + role-filtered nav).
  - `src/features/` — `auth/` (`AuthContext.tsx`, `LoginPage.tsx`), `map/` (`WarehouseMapPage.tsx`), `shuttle/` (`ShuttlePage.tsx`), `dashboard/` (`DashboardPage.tsx`), `users/` (`UsersPage.tsx`).
  - `tests/` — `helpers.ts` and `wms.spec.ts` (Playwright E2E suite).
  - `vite.config.ts`, `playwright.config.ts`, `tsconfig.json`, `vercel.json`, `README.md`, `DESIGN.md`, `AI_USAGE.md`, `.env.example`.

## Local Commands

```bash
npm install
HOST=127.0.0.1 PORT=5173 VITE_API_BASE_URL=http://127.0.0.1:8000 npm start

npm run check        # tsc --noEmit && oxlint . && oxfmt --check .
npm run format       # oxfmt .
npm run build        # vite build
npm test             # playwright test (requires running UI + API and EVAL_* env vars)
```

## Non-Negotiable Invariants

- **Vite & API base URL contract:** `vite.config.ts` must honor `HOST`, `PORT` (`strictPort: true`), and `VITE_API_BASE_URL` / `REACT_APP_API_BASE_URL` / `API_BASE_URL` (shell env overrides `.env*`; trailing slashes stripped via `define.__API_BASE_URL__`).
- **Playwright harness contract:** `playwright.config.ts` uses Chromium only (`workers: 1`), must honor `UI_BASE_URL` / `BASE_URL` and `PLAYWRIGHT_JSON_OUTPUT_FILE` (`list` + full `json` reporter), and must **never** configure `webServer` (the evaluator starts UI and API externally). Tests read `API_BASE_URL` (falling back to `VITE_API_BASE_URL` / `REACT_APP_API_BASE_URL`) plus `EVAL_*` env vars (without trimming password whitespace) and reserve needed free cells via `ensureFreeLocations` before `uiLogin` so 23/24 and 24/24 starting states succeed cleanly, cleaning up `PW-` pallets and `pw_u_` users in `afterEach`.
- **UI & Accessibility:** Keep the 5×5 grid (`A1` transfer point + `24` storage cells) with green/red/sky styling **plus** non-color text badges (`FREE`, `OCCUPIED`/`OCC`, `TRANSFER`/`XFER`) and icons, zero horizontal overflow at `375x812` mobile width, `2000ms` active-tab polling without blanking loaded pages on transient errors, and `DashboardPage` code-split via `React.lazy`.
- **Security & Documentation hygiene:** Never use `dangerouslySetInnerHTML`, never commit `.env` or hosted passwords, and keep `README.md`, `DESIGN.md`, and `AI_USAGE.md` accurate to the code.
