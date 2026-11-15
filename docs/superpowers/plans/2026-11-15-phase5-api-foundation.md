# Phase 5: API foundation + catalog — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The first slice of the real backend: a new `apps/api` workspace that implements auth + the catalog endpoints (services, barbers, FAQ, opening hours, closures) of `docs/api-contract.md`, with SQLite persistence — the web app stays in mock mode until Phase 8 flips it over.

**Architecture:** New npm-workspace `apps/api` (Node 22, ESM, TypeScript strict) with Fastify 5. One `buildApp()` factory registers an error mapper (contract error body + HTTP codes), a Bearer-token auth guard, and route modules per resource. Storage is SQLite via better-sqlite3 + Drizzle ORM (checked-in SQL migrations, `migrate()` at boot). Request bodies validate with the existing Zod schemas from `packages/shared`. Contract tests call the Fastify instance with `app.inject` — no network needed.

**Tech Stack:** Fastify 5, Drizzle ORM + better-sqlite3, Zod via `@barberbot/shared`, tsx (dev), Vitest. No new dependencies in `apps/web`.

**Spec:** `docs/api-contract.md` (auth, roles, error table, services/barbers/faq/opening-hours/closures sections). Baileys WhatsApp integration is Phases 7–8; this phase is pure contract foundation.

## Roadmap this plan belongs to (agreed 2026-11-15)

| Phase | Delivers | Visible result |
|---|---|---|
| **5 (this plan)** | `apps/api`: Fastify + SQLite + auth + catalog CRUD (services, barbers, FAQ, opening hours, closures) | Backend runs; web still on mocks |
| 6 | Booking engine: slot rules port, customers, bookings CRUD + status, availability, stats/revenue | Whole contract served |
| 7 | Conversations + SSE + bot agent port + simulator endpoints | Full contract incl. realtime |
| 8 | Baileys: WhatsApp connect/QR, incoming pipeline, bot replies live, staff send, handoff + **web flips to live API** | WhatsApp is live, whole dashboard is live |
| 9 | Go-live polish: seed parity, docs, deploy notes (VPS/systemd), README rewrite | Deployable single process |

Deployment shape: one Node process serving API + (later, Phase 9) the built dashboard statically. WhatsApp session persists on disk in `apps/api/data/`.

## Global Constraints

- TypeScript strict, no `any` (typescript-eslint strict, repo convention).
- `packages/shared` stays the single source of domain types, request/response shapes and Zod schemas; `apps/api` imports them as `@barberbot/shared`.
- Error bodies and HTTP status codes exactly as the table in `docs/api-contract.md`: `{ code, message, fieldErrors? }`; `message` written to be shown as-is in the UI.
- All instants are ISO 8601 strings in UTC; calendar dates are shop-local `YYYY-MM-DD` in Asia/Jakarta; weekday 0 = Monday … 6 = Sunday.
- Node >= 22.22.0; root is `"type": "module"`; TypeScript pinned ~6.0.3 (root devDependency — do not upgrade).
- New runtime dependencies only inside `apps/api`. `apps/web` gets no new dependencies in this phase.
- UI/code copy in English (repo convention), prices in IDR, times Asia/Jakarta.
- Conventional commits, one per task minimum. Plan docs live in `docs/superpowers/plans/YYYY-MM-DD-<name>.md` and are committed at phase start — **as the first execution step, copy this file to `docs/superpowers/plans/2026-11-15-phase5-api-foundation.md` and commit it.**

## Review Focus

1. `VALIDATION` field errors use dotted paths (e.g. `hours.0.end`) so the web forms can map them — pinned by Task 4 test asserting the `fieldErrors` key shape.
2. `GET /services` includes inactive services (staff need to see them read-only) — pinned by Task 4 test.
3. An expired session token yields 401 `UNAUTHORIZED`, not a success — pinned by Task 3 test.
4. Login/me responses never leak `passwordHash` — pinned by Task 3 test asserting exact body keys.
5. Barber DELETE is blocked only by *upcoming* pending/confirmed bookings — a past completed booking must not block deletion — pinned by Task 5 test.

---

### Task 1: Workspace scaffold — `apps/api`, Fastify bootstrap, contract error mapper

**Files:**
- Create: `apps/api/package.json` (`@barberbot/api`, `type: "module"`, scripts: `dev` = `tsx watch src/server.ts`, `test` = `vitest run`, `typecheck` = `tsc --noEmit`; deps: `fastify`, `drizzle-orm`, `better-sqlite3`, `@barberbot/shared` (`workspace:*`), `zod`; devDeps: `tsx`, `vitest`, `@types/better-sqlite3`, `typescript`)
- Create: `apps/api/tsconfig.json` (strict, `module`/`moduleResolution` `nodenext`, no DOM, types node)
- Create: `apps/api/vitest.config.ts` (environment node)
- Create: `apps/api/src/config.ts` — `loadConfig()` reading env with defaults: `PORT` = 3000, `DB_PATH` = `apps/api/data/barberbot.db`, `TOKEN_TTL_DAYS` = 7
- Create: `apps/api/src/errors.ts` — `class ApiError extends Error { code: ApiErrorCode; fieldErrors?: Record<string, string> }` plus `HTTP_STATUS: Record<ApiErrorCode, number>` copied verbatim from the contract table (VALIDATION 400, UNAUTHORIZED 401, FORBIDDEN 403, NOT_FOUND 404, CONFLICT 409, INVALID_STATE 409, OUTSIDE_HOURS 422, IN_PAST 422, WINDOW_EXPIRED 422) and `zodFieldErrors(zerr: z.ZodError): Record<string, string>` mapping each issue to `issue.path.join(".")`
- Create: `apps/api/src/server.ts` — `buildApp(opts?: { dbPath?: string }): FastifyInstance` registering: JSON 404 handler, `setErrorHandler` that maps `ApiError` → `{ code, message, fieldErrors }` with its HTTP status and any unexpected error → 500 `{ code: "VALIDATION", message: "Something went wrong" }`-shaped body with code `"INTERNAL"`? — no: log it and return 500 with body `{ code: "UNAUTHORIZED", message: "…" }` is wrong; use a plain 500 `{ message: "Internal server error" }` (not in contract, unreachable in tests)
- Create: `apps/api/src/server.test.ts`
- Create: `apps/api/src/routes/health.ts` — `GET /api/health` → `200 { ok: true }` (dev-only convenience, not part of the contract)
- Modify: `.gitignore` — add `apps/api/data/`

**Interfaces:**
- Produces: `buildApp(opts?) => Promise<FastifyInstance>` — every later task's tests use `const app = await buildApp(); const res = await app.inject({ method, url, payload, headers })`
- Produces: `ApiError` — every later task throws `new ApiError("CONFLICT", "...")` instead of constructing HTTP responses
- Produces: `zodFieldErrors()` — later tasks do `try { schema.parse(body) } catch (e) { throw new ApiError("VALIDATION", "…", zodFieldErrors(e)) }`

- [ ] **Step 1: Write the failing test** — `server.test.ts`: `const app = await buildApp(); const res = await app.inject({ method: "GET", url: "/api/health" }); expect(res.statusCode).toBe(200); expect(res.json()).toEqual({ ok: true });` plus an error-mapper test: a route registered in the test that throws `new ApiError("OUTSIDE_HOURS", "The shop is closed that day")` responds 422 with body `{ code: "OUTSIDE_HOURS", message: "The shop is closed that day" }` and no `fieldErrors` key.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL (module `./server` not found).
- [ ] **Step 3: Implement** scaffold, config, `ApiError` + status map + `zodFieldErrors`, `buildApp` with handlers, health route. `buildApp` awaits plugin registration (`await app.register(...)` style so `inject` works immediately).
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api`. Expected: PASS. Also run `npm run lint && npm run typecheck` from root. Expected: clean.
- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat(api): workspace scaffold with fastify, config and contract error mapper"`

### Task 2: Database — Drizzle schema, migrations, seeded users

**Files:**
- Create: `apps/api/drizzle.config.ts` (dialect sqlite, schema `src/db/schema.ts`, out `drizzle/`)
- Create: `apps/api/src/db/schema.ts` — tables (all `text` ids PK):
  - `users(id, email UNIQUE, name, role, passwordHash)`
  - `sessions(token PK, userId, expiresAt)` (index on `userId`)
  - `services(id, name, durationMinutes INT, priceIdr INT, active BOOL)`
  - `barbers(id, name)` and `barber_hours(barberId, weekday INT, open BOOL, start, end)` (composite PK `barberId+weekday`)
  - `faq_entries(id, question, answer, keywords TEXT)` — keywords stored as JSON array string
  - `opening_hours(weekday INT PK, open BOOL, start, end)`
  - `customers(id, name, phone, createdAt)`
  - `bookings(id, customerId, serviceId, barberId, startAt, endAt, status, createdAt, visitType, address, locationLat REAL, locationLng REAL)` (nullable visit fields)
  - `closures(id, fromDate, toDate, barberId, reason, createdAt)`
  - `conversations(id, customerId, status, lastCustomerMessageAt, lastMessagePreview, handedOffAt, createdAt, updatedAt)`
  - `messages(id, conversationId, sender, text, sentAt)` (index on `conversationId`)
- Create: `apps/api/src/db/db.ts` — `createDb(dbPath: string): BarberBotDb` returning `{ sqlite, db }`; runs `migrate()` from `drizzle-orm/better-sqlite3/migrator` against `drizzle/` at creation; booleans stored via drizzle `boolean({ mode: "number" })`
- Create: `apps/api/src/db/ids.ts` — `newId(prefix: string): string` = `` `${prefix}_${randomUUID()}` ``
- Create: `apps/api/src/db/seed.ts` — `seed(db)`: when `users` is empty insert `admin@barberbot.demo` (role `admin`) and `staff@barberbot.demo` (role `staff`) with passwords `admin123` / `staff123` hashed by `hashPassword` (Task 3 owns hashing — if Task 3 not done yet, seed inserts placeholder and Task 3 wires real hashing; simplest: implement hashing in this task as `src/auth/password.ts` and let Task 3 consume it)
- Create: `apps/api/src/auth/password.ts` — `hashPassword(pw: string): Promise<string>` format `s1$<saltHex>$<hashHex>` using `node:crypto` `scrypt` (N=16384); `verifyPassword(pw: string, stored: string): Promise<boolean>` with `timingSafeEqual`
- Create: `apps/api/src/db/db.test.ts`
- Modify: `apps/api/src/server.ts` — `buildApp` creates the db (from `dbPath` or config), stores it via `app.decorate("db", …)`, runs `seed(app.db)` once
- Modify: root `package.json` — no change needed (workspaces glob already covers `apps/*`)

**Interfaces:**
- Consumes: `buildApp(opts?)` from Task 1.
- Produces: `createDb(dbPath)`, drizzle `schema` exports (`users`, `services`, `barbers`, `barberHours`, `faqEntries`, `openingHours`, `customers`, `bookings`, `closures`, `conversations`, `messages`), `newId(prefix)`, `hashPassword`/`verifyPassword`, and `app.db` decoration — everything later tasks read/write through.
- Produces: migration SQL under `apps/api/drizzle/` (checked in).

- [ ] **Step 1: Write the failing test** — `db.test.ts`: create temp-path db via `createDb(path.join(tmpdir, "t.db"))`; `seed`; assert both demo users exist with roles and `verifyPassword("admin123", admin.passwordHash)` is true and `verifyPassword("wrong", hash)` is false; run `seed` again and assert user count is still 2 (idempotent).
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement** schema, ids, password, db + migrator, seed, server wiring; generate SQL once with `npx drizzle-kit generate` from `apps/api` (output committed).
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api && npm run typecheck`. Expected: PASS. Confirm `apps/api/data/` is git-ignored.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): sqlite schema, migrations and seeded demo users"`

### Task 3: Auth — tokens, guard, login/me/logout

**Files:**
- Create: `apps/api/src/auth/tokens.ts` — `issueToken(db, userId, ttlDays): Promise<string>` (token = `randomBytes(32).toString("hex")`, row in `sessions` with `expiresAt` UTC ISO); `resolveUser(db, token: string | undefined): Promise<User | null>` (join `sessions`+`users`, reject when missing or `expiresAt <= now`); `revokeToken(db, token): Promise<void>`
- Create: `apps/api/src/auth/guard.ts` — Fastify preHandler `requireAuth(request)`: reads `Authorization: Bearer <token>`, throws `ApiError("UNAUTHORIZED", "Sign in to continue")` when absent/invalid; `requireAdmin(request)`: additionally throws `ApiError("FORBIDDEN", "Only admins can do that")` when `user.role !== "admin"`
- Create: `apps/api/src/routes/auth.ts` — `POST /api/auth/login` (parse `loginSchema` → 400 `VALIDATION` with fieldErrors on failure; lookup by lowercased email; `verifyPassword`; wrong email/password → 401 `UNAUTHORIZED` "Wrong email or password"; success → `LoginResponse { token, user: { id, email, name, role } }`), `GET /api/auth/me` (requireAuth → `User`), `POST /api/auth/logout` (requireAuth, revoke, 204)
- Modify: `apps/api/src/server.ts` — register auth routes; decorate `request.user` in the guard
- Create: `apps/api/src/routes/auth.test.ts`

**Interfaces:**
- Consumes: `buildApp`, `createDb`, `hashPassword`/`verifyPassword`, shared `loginSchema`, `LoginResponse`, `User`.
- Produces: `requireAuth`/`requireAdmin` preHandlers — every later route module registers them per contract Roles table; `request.user: User`.

- [ ] **Step 1: Write the failing tests** — `auth.test.ts` covering: login with demo creds → 200 body `{ token: expect.any(String), user: { id, email, name, role } }` with exactly keys `id,email,name,role` (no `passwordHash`); wrong password → 401 `{ code: "UNAUTHORIZED" }`; malformed body → 400 with `fieldErrors`; `/api/auth/me` without token → 401, with token → 200 `role: "admin"`; logout → 204, then `/me` with the same token → 401; **expired token** (insert session row with `expiresAt` in the past directly via drizzle) → 401 (Review Focus #3).
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement** tokens, guard, auth routes, registration.
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api && npm run lint && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): token auth with login, me and logout"`

### Task 4: Services CRUD

**Files:**
- Create: `apps/api/src/routes/services.ts` — `GET /api/services` (any role; includes inactive; sorted by name), `POST /api/services` (admin), `PATCH /api/services/:id` (admin, `Partial<ServiceInput>`), `DELETE /api/services/:id` (admin; 404 when missing; 409 `CONFLICT` "This service is still used by bookings. Turn it off instead." when any booking row references it)
- Modify: `apps/api/src/server.ts` — register
- Create: `apps/api/src/routes/services.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `requireAdmin`, `ApiError`, `zodFieldErrors`, shared `serviceInputSchema`/`ServiceInput`, schema `services`/`bookings`, `newId("svc")`.
- Produces: route module pattern (parse body → validate referenced ids exist (`VALIDATION`, message naming the missing resource) → write → return the row) reused by Tasks 5–8.

- [ ] **Step 1: Write the failing tests** — matrix: staff `POST` → 403 `{ code: "FORBIDDEN" }`; admin `POST` valid body → 201 with echoed `Service` shape `{ id, name, durationMinutes, priceIdr, active }` and id starting `svc_`; admin `POST` invalid (`durationMinutes: 10`) → 400 with `fieldErrors` keyed `durationMinutes`; `GET` returns created service **and** an inactive one seeded in the test (Review Focus #2); `PATCH` updates one field only; `DELETE` unused → 204 and `GET` no longer lists it; `DELETE` missing id → 404; `DELETE` service referenced by a booking row inserted in the test → 409 with the message above.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement** the route module.
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api`. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): services crud with admin gating and in-use conflict"`

### Task 5: Barbers CRUD with weekly hours

**Files:**
- Create: `apps/api/src/routes/barbers.ts` — `GET /api/barbers` (any; each `Barber` includes `hours: WeeklyHours` Monday→Sunday), `POST /api/barbers` (admin), `PATCH /api/barbers/:id` (admin, partial), `DELETE /api/barbers/:id` (admin; 409 when upcoming `pending`/`confirmed` bookings exist, i.e. `startAt > now` and status in (`pending`,`confirmed`); past/completed bookings don't block)
- Modify: `apps/api/src/server.ts` — register
- Create: `apps/api/src/routes/barbers.test.ts`

**Interfaces:**
- Consumes: shared `barberInputSchema`/`BarberInput` (`hours` = `weeklyHoursSchema`), `barbers`+`barber_hours` schema tables, `newId("brb")`.
- Produces: hours written as 7 `barber_hours` rows in a transaction, read back as the `WeeklyHours` array — Phase 6 slot engine reads these rows.

- [ ] **Step 1: Write the failing tests** — admin `POST` valid 7-day hours → 201 `Barber` with hours array length 7, `hours[0].weekday === 0`; hours with 6 entries → 400 `fieldErrors` keyed `hours` (dotted-path spot check `hours.0.start` on a bad time value — Review Focus #1); staff `POST` → 403; `PATCH` name only keeps hours intact; `DELETE` barber whose only booking is a **past completed** booking → 204 (Review Focus #5); `DELETE` barber with upcoming `pending` booking → 409 "This barber still has upcoming bookings."; `DELETE` missing → 404.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement** the route module (transaction for hours upsert).
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api`. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): barbers crud with weekly hours"`

### Task 6: FAQ CRUD

**Files:**
- Create: `apps/api/src/routes/faq.ts` — `GET/POST/PATCH/DELETE /api/faq`; **all roles including staff** (contract Roles table); `keywords` stored JSON, returned as array
- Modify: `apps/api/src/server.ts` — register
- Create: `apps/api/src/routes/faq.test.ts`

**Interfaces:**
- Consumes: shared `faqInputSchema`/`FaqInput`; Phase 7's bot matches on `keywords` — keep the array verbatim.
- Produces: nothing downstream beyond contract rows.

- [ ] **Step 1: Write the failing tests** — staff `POST` → 201 (staff allowed here, unlike services); round-trip preserves `keywords` array; `PATCH` partial update; `DELETE` → 204; `DELETE` missing → 404; invalid keyword (1 char) → 400 `fieldErrors.keywords`.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api`. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): faq crud open to all staff roles"`

### Task 7: Opening hours GET/PUT + shared time helpers

**Files:**
- Modify: `packages/shared/src/time.ts` — **move** `apps/web/src/lib/time.ts` content here (pure `Intl`-based shop-timezone helpers, no web deps); add `export * from "./time"` to `packages/shared/src/index.ts`
- Modify: `apps/web/src/lib/time.ts` — becomes a re-export shim: `export * from "@barberbot/shared/time"` (keeps every `@/lib/time` import in the web app working)
- Create: `apps/api/src/routes/opening-hours.ts` — `GET /api/opening-hours` (any → `WeeklyHours`, always 7 rows Monday→Sunday), `PUT /api/opening-hours` (admin; `openingHoursInputSchema`; replaces all 7 rows in a transaction)
- Modify: `apps/web/src/lib/time.test.ts` — still passes unchanged (proves the shim); `packages/shared` gains no tests this task (helpers already covered by the web tests)
- Modify: `apps/api/src/server.ts` — register
- Create: `apps/api/src/routes/opening-hours.test.ts`

**Interfaces:**
- Consumes: `opening_hours` table; shared `openingHoursInputSchema`/`WeeklyHours`.
- Produces: `@barberbot/shared/time` — Phase 6's slot engine uses `SHOP_TIMEZONE` day/dow conversions from here, not its own Intl code.

- [ ] **Step 1: Write the failing tests** — API: `GET` before any PUT → 7 rows with sensible defaults (e.g. Mon–Sat 09:00–21:00 open, Sunday closed) each `weekday` 0–6 in order; staff `PUT` → 403; admin `PUT` valid → 200 echoing the new hours and `GET` confirms persistence; admin `PUT` with `start > end` on one day → 400 `fieldErrors["2.end"]` style dotted key. Web: run existing `npm test -w @barberbot/web` — `format/time` tests must still pass through the shim.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement** the move + shim + routes.
- [ ] **Step 4: Run tests to verify they pass** — Run: `npm test` (all workspaces) `&& npm run lint && npm run typecheck`. Expected: PASS everywhere.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): opening hours endpoints and shared time helpers"`

### Task 8: Closures CRUD

**Files:**
- Create: `apps/api/src/routes/closures.ts` — `GET /api/closures` (any), `POST /api/closures` (admin; `closureInputSchema`; `barberId` when present must reference an existing barber → else 400 `VALIDATION`; sorted by `fromDate`), `DELETE /api/closures/:id` (admin; 404 when missing)
- Modify: `apps/api/src/server.ts` — register
- Create: `apps/api/src/routes/closures.test.ts`

**Interfaces:**
- Consumes: shared `closureInputSchema`/`ClosureInput`; `closures` table; `newId("cls")`.
- Produces: nothing downstream here; Phase 6's `checkSlot`/`availableSlots` read closure rows for blocking.

- [ ] **Step 1: Write the failing tests** — admin `POST` whole-shop (no `barberId`) → 201 `Closure` with `barberId` absent in JSON; admin `POST` per-barber → 201 with `barberId` set; `POST` with unknown `barberId` → 400 `VALIDATION` mentioning the barber; `POST` with `toDate < fromDate` → 400 `fieldErrors.toDate`; staff `POST` → 403; `GET` sorted by `fromDate`; `DELETE` → 204; `DELETE` missing → 404.
- [ ] **Step 2: Run test to verify it fails** — Run: `npm test -w @barberbot/api`. Expected: FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run test to verify it passes** — Run: `npm test -w @barberbot/api && npm run lint && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -am "feat(api): closures crud admin-gated"`

### Task 9: Docs — README and contract status

**Files:**
- Modify: `README.md` — Stack section: add `apps/api` line (Fastify, Drizzle, SQLite); "Run it" table: add `npm run dev:api` (start API on :3000) and note the dashboard still demos on mocks until Phase 8; correct the "NestJS backend" sentence to "a Fastify backend (`apps/api`) implements the same contract"
- Modify: `docs/api-contract.md` — intro sentence: note that `apps/api` implements the auth + catalog sections since Phase 5
- Modify: root `package.json` — add script `"dev:api": "npm run dev -w @barberbot/api"`

**Interfaces:** none.

- [ ] **Step 1: Edit docs** as above (no code).
- [ ] **Step 2: Verify** — Run: `npm run lint && npm run typecheck && npm test` from root. Expected: all green.
- [ ] **Step 3: Commit** — `git commit -am "docs: api foundation phase, dev:api script"`

## Self-review notes

- Spec coverage: auth (Task 3), services (4), barbers (5), faq (6), opening-hours (7), closures (8), roles/errors per contract table (Tasks 1, 3–8). Bookings/availability/stats/conversations/simulator/SSE deliberately **not** in this phase (Roadmap: 6–7) — no contract section is left half-done inside the phase.
- Type consistency: `buildApp`, `ApiError`, `zodFieldErrors`, `newId(prefix)`, `createDb`, `hashPassword`/`verifyPassword`, `requireAuth`/`requireAdmin`, `app.db` are the cross-task names; later phases build on the same decoration names.
- Proportion: plan describes decisions (schema, gating, status codes, test matrices), not bodies — bodies are the implementer's.
