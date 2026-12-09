# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

BarberBot: admin dashboard for a fictional WhatsApp AI booking agent (barbershop, Jakarta). Portfolio project. npm workspaces monorepo, Node >= 22.22, ESM everywhere.

- `apps/web` — React 19 + Vite + Tailwind/shadcn dashboard.
- `apps/api` — Fastify + Drizzle + better-sqlite3 backend. **Partial:** only auth + catalog (services, barbers, FAQ, opening hours, closures). Customers, bookings/availability, conversations/realtime, stats, simulator come in later phases.
- `packages/shared` — domain types, request/response types, Zod schemas, time helpers (`@barberbot/shared`, `@barberbot/shared/time`). Consumed as TS source, no build step.
- `docs/api-contract.md` — source of truth for every endpoint, error code and rule. Update it with any API change.

## Commands

Run from repo root.

```bash
npm run dev          # web at :5173 (mocks on)
npm run dev:api      # api at :3000 (tsx watch)
npm run lint         # eslint .
npm run typecheck    # tsc across workspaces
npm test             # vitest in all workspaces
npm run build        # web production build (tsc + vite), mocks enabled
```

Single test:

```bash
npm test -w @barberbot/api -- src/routes/services.test.ts
npm test -w @barberbot/web -- booking-form-dialog -t "name of test"
```

API env: `PORT` (3000), `DB_PATH` (`apps/api/data/barberbot.db`), `TOKEN_TTL_DAYS` (7). Schema changes: edit `apps/api/src/db/schema.ts`, generate migration with drizzle-kit (`apps/api/drizzle.config.ts`, output in `apps/api/drizzle/`).

## Architecture

**Web talks to a mock API, not `apps/api` yet.** `VITE_USE_MOCKS=true` (dev and prod build) makes `main.tsx` start an MSW service worker that answers `/api/*` from `apps/web/src/mocks/` (in-memory store persisted to `localStorage`, seed rebuilt each new week, domain rules in `mocks/rules.ts`, scripted Simulator bot in `mocks/agent.ts`). Pages make real HTTP calls and never know about the mock. With mocks off, mock code is never loaded; set `VITE_API_BASE_URL`. Wiring web to `apps/api` is a future integration phase.

- `apps/web/src/api/client.ts` is the only code calling `fetch`. `api/realtime.ts` is the only transport code for live updates (SSE with `?access_token=` against a real API; timer polling in mock mode).
- Server state: TanStack Query (`api/query-keys.ts`). Forms: React Hook Form + Zod schemas from `packages/shared`.
- `components/ui/` is shadcn-generated; app components live in `components/` and `features/<screen>/`.
- Roles: admin does everything; staff is read-only on barbers, services, opening hours (`features/auth/permissions.ts`; server enforces via `apps/api/src/auth/guard.ts`).

**API app (`apps/api/src`):** `server.ts` exports `buildApp({ dbPath, bodyLimit })` (used by tests and `main.ts`); it seeds the DB on boot, installs a central error handler mapping `ApiError` codes to HTTP status (`errors.ts`), and registers each route module under `/api/<name>`. Errors must match the contract body `{ code, message, fieldErrors? }`. Route tests build the app against a temp/in-memory DB.

- Routes map: `apps/web/src/lib/map.ts` wraps Leaflet with Esri World Imagery satellite tiles (keep the Esri attribution). Map creation is async, so `routes-page.tsx` chains builds on a ref; do not call `L.map` twice on one container.
- Theme: `lib/theme.ts` + `.dark` tokens in `index.css`; an inline script in `index.html` applies the saved theme before first paint. Use token classes (`bg-surface`, `text-muted-foreground`), never hard-coded colours.
- `components/command-palette.tsx` (Ctrl/⌘+K) builds its page list from `components/layout/nav-items.ts`; a new nav item shows up there automatically.

## Conventions that matter

- Time: instants are UTC ISO strings; query dates (`from`, `to`, `date`) are shop-local `YYYY-MM-DD` in Asia/Jakarta (UTC+7). Weekdays 0 = Monday … 6 = Sunday. Shared helpers in `packages/shared/src/time.ts`; UI always displays WIB.
- Money: whole-rupiah integers in `priceIdr` fields.
- Success responses return the resource unwrapped; `DELETE` returns 204.
- TypeScript strict, no `any` (typescript-eslint strict).
- Domain rules (no double booking per barber, slot fits opening and barber hours, no past start, status lifecycle) exist twice: `apps/web/src/mocks/rules.ts` and, as bookings land, in the API. Keep error codes identical to the contract.
