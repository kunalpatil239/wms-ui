# WMS UI

React + TypeScript frontend for the 5x5 grid Warehouse Management System, connected to [wms-api](https://github.com/kunalpatil239/wms-api).

## Tech Stack

- React 19, TypeScript, Vite
- Tailwind CSS
- React Router, TanStack Query, Recharts, Zod
- Playwright for end-to-end tests

## Local Setup

Make sure `wms-api` is running on `http://127.0.0.1:8000` first, then:

```bash
npm install
HOST=127.0.0.1 PORT=5173 VITE_API_BASE_URL=http://127.0.0.1:8000 npm start
```

## Environment Variables

See `.env.example` for defaults:

- `VITE_API_BASE_URL` — backend API base URL (baked at build time by Vite).
- `HOST` / `PORT` — local dev server host and port (defaults to `127.0.0.1:5173`).
- `API_BASE_URL` / `UI_BASE_URL` — target URLs for Playwright E2E tests.
- `EVAL_ADMIN_*`, `EVAL_AUDITOR_*`, `EVAL_TECHNICIAN_*` — credentials used by Playwright test fixtures.

## Scripts

```bash
npm run check   # typecheck, lint, and format check
npm run build   # production build to dist/
npm test        # run Playwright E2E suite
```

## Documentation

- [Design Document](./DESIGN.md)
- [AI Usage](./AI_USAGE.md)
