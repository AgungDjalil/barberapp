# Phase 4: Shop closures (holidays & barber time off) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The shop can block specific dates (whole shop or one barber, e.g. public holidays or leave); the slot engine, availability, the calendar and the bot all respect them; staff manage them on the Opening hours page.

**Architecture:** `Closure { fromDate, toDate, barberId?, reason? }` in the shared contract (absent `barberId` = whole shop; closures cover whole calendar days). `checkSlot`/`availableSlots` reject slots inside a closure with the existing `OUTSIDE_HOURS` code; the calendar empties a column's work ranges on a closed day (already fully shaded by `time-grid`). CRUD via `GET/POST/DELETE /closures` (POST/DELETE admin-only). The mock store version bumps to 2 so persisted v1 stores reseed with the new field.

**Tech Stack:** Existing stack; no new dependencies.

**Spec:** Agreed in conversation (brainstorming, 2026-11-13, approved): closures per date or range, optional per-barber, with reason; UI section on the Opening hours page; slot engine rejects with `OUTSIDE_HOURS`; the calendar marks closed days.

**Repo conventions for the executor:**
- Commands from the repo root; component tests mock `api.*`; mock-API tests through the MSW pipeline.
- Branch `feat/phase4-closures` from current `main`; merge back at the end.

## Global Constraints

Same as Phases 1–3 (TS strict no `any`; shared package single source of types/schemas; only `client.ts` fetches the API; English copy; Asia/Jakarta via `lib/time`; query keys from `query-keys.ts`; no new runtime dependencies; contract-consistent error codes; conventional commits).

## Review Focus

1. A closure only blocks its own barber when `barberId` is set — other barbers stay bookable that day. Pinned in Task 2.
2. Closures block the bot and availability too (they flow through `checkSlot`), not just the staff form. Pinned in Task 2 (`availableSlots`) and Task 3 (agent uses the same rules).
3. A persisted v1 mock store (no `closures` field) must not crash — the version bump reseads it. Pinned in Task 1 (store version test).
4. Booking editing keeps respecting closures (`updateBooking` path). Pinned in Task 2.

---

### Task 1: Contract — `Closure`, schema, store v2, seed, docs

**Files:**
- Modify: `packages/shared/src/domain.ts` (`Closure`), `packages/shared/src/schemas.ts` (`closureInputSchema`, `ClosureInput`)
- Modify: `apps/web/src/mocks/db.ts` (`closures: Closure[]`, `version: 2`), `apps/web/src/mocks/store.ts` (version check 2), `apps/web/src/mocks/seed.ts` (one demo closure next week)
- Modify: `docs/api-contract.md`
- Test: extend `apps/web/src/mocks/handlers/handlers.test.ts` (seed contains the closure)

**Interfaces:**
- Produces (Tasks 2–4 consume exactly):
  ```ts
  // packages/shared/src/domain.ts — after Booking
  /** The shop or one barber is closed for whole calendar days, from/to inclusive. */
  export interface Closure {
    id: ID;
    fromDate: ISODate;
    toDate: ISODate;
    /** Absent means the whole shop. */
    barberId?: ID;
    reason?: string;
    createdAt: ISODateTime;
  }
  // packages/shared/src/schemas.ts
  export const closureInputSchema = z
    .object({
      fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
      toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date"),
      barberId: idSchema.optional(),
      reason: z.string().trim().max(120, "At most 120 characters").optional(),
    })
    .refine((c) => c.toDate >= c.fromDate, {
      message: "The end date must be on or after the start date",
      path: ["toDate"],
    });
  export type ClosureInput = z.infer<typeof closureInputSchema>;
  ```
- MockDb: `version: 2` (type + literal in `db.ts` and `store.ts` readStored check), `closures: Closure[]`. Seed: one closure next week — `{ id: "cls_renovation", fromDate: addDays(monday, 10), toDate: addDays(monday, 10), reason: "Shop renovation", createdAt: minutesAgo(now, 60) }` — and the `MockDb` return gains `closures`.

- [ ] **Step 1: Write the failing test** in `handlers.test.ts` "seeds the expected amounts of data": `expect(((await call("GET", "/api/closures", undefined, token)).body as unknown[]).length)` — no handler yet; instead assert via the store: import `createSeed`, `expect(createSeed(new Date()).closures).toHaveLength(1)` — a direct unit check in a new describe at the bottom of the file.
- [ ] **Step 2: Run to verify it fails** — `npm test -w @barberbot/web -- handlers.test` → FAIL (`closures` missing).
- [ ] **Step 3: Implement** per Interfaces (version bump: change `version: 1` → `2` in `db.ts` type, `store.ts` check, and `seed.ts` return; this reseeds old localStorage stores — intended).
- [ ] **Step 4: Run to verify it passes** + full suite + `npm run typecheck` + lint.
- [ ] **Step 5: Commit** — `feat: closure contract, store v2 and demo closure`.

`docs/api-contract.md`: endpoint rows
```
| GET    | /closures         | | Closure[] | any   | |
| POST   | /closures         | ClosureInput | Closure (201) | admin | Whole-shop when `barberId` is absent. |
| DELETE | /closures/:id     | | 204 | admin | |
```
plus under Booking rules: `6. A closure blocks every start on its dates (whole shop, or the one barber when barberId is set) with OUTSIDE_HOURS.`

---

### Task 2: Rules — closures block slots

**Files:**
- Modify: `apps/web/src/mocks/rules.ts` (`SlotContext.closures`, `AvailabilityContext.closures`, `checkSlot`, `availableSlots`)
- Modify: `apps/web/src/mocks/ops.ts` (`createBooking`, `updateBooking` pass `closures: db.closures`)
- Test: extend `apps/web/src/mocks/rules.test.ts`

**Interfaces:**
- `checkSlot` closure check runs after the barber-hours check, before the conflict check:
  ```ts
  const closure = (ctx.closures ?? []).find(
    (c) => start.date >= c.fromDate && start.date <= c.toDate && (!c.barberId || c.barberId === ctx.barber.id),
  );
  if (closure) {
    const day = formatDate(shopDateTimeToIso(start.date, "12:00"));
    return {
      code: "OUTSIDE_HOURS",
      message: closure.barberId
        ? `${ctx.barber.name} is off on ${day}.`
        : `The shop is closed on ${day}${closure.reason ? ` (${closure.reason})` : ""}.`,
    };
  }
  ```
  (`formatDate` from `@/lib/format` is already imported in rules.ts.)
- `SlotContext`/`AvailabilityContext` gain `closures?: readonly Closure[] | undefined` (import the type from `@barberbot/shared`).

- [ ] **Step 1: Write the failing tests** in `rules.test.ts` (existing fixture style; `allWeek` helpers exist):
```ts
describe("checkSlot: closures", () => {
  const closures = [
    { id: "cls_1", fromDate: MONDAY, toDate: MONDAY, reason: "Shop renovation", createdAt: NOW.toISOString() },
    { id: "cls_2", fromDate: MONDAY, toDate: MONDAY, barberId: raka.id, reason: "Leave", createdAt: NOW.toISOString() },
  ];
  it("rejects a slot on a shop-wide closure day with the reason", () => {
    const error = checkSlot(shopDateTimeToIso(MONDAY, "11:00"), ctx({ closures: [closures[0]] }));
    expect(error?.code).toBe("OUTSIDE_HOURS");
    expect(error?.message).toContain("Shop renovation");
  });
  it("rejects only the closed barber on a barber-specific closure", () => {
    expect(checkSlot(shopDateTimeToIso(MONDAY, "11:00"), ctx({ closures: [closures[1]] }))?.code).toBe("OUTSIDE_HOURS");
    expect(checkSlot(shopDateTimeToIso(MONDAY, "12:00"), ctx({ barber: dimas, closures: [closures[1]] }))).toBeNull();
  });
  it("keeps booking outside the closure range", () => {
    expect(checkSlot(shopDateTimeToIso("2026-11-17", "11:00"), ctx({ closures }))).toBeNull();
  });
});
```
- [ ] **Step 2: Run to verify they fail** — focused FAIL (closures ignored).
- [ ] **Step 3: Implement** per Interfaces (both `ops.ts` call sites gain `closures: db.closures`).
- [ ] **Step 4: Run to verify they pass** + full suite + typecheck + lint.
- [ ] **Step 5: Commit** — `feat: closures block slots, availability and bookings`.

---

### Task 3: Closures API

**Files:**
- Create: `apps/web/src/mocks/handlers/closures.ts`
- Modify: `apps/web/src/mocks/handlers/index.ts` (register)
- Modify: `apps/web/src/api/client.ts` (`closures` group), `apps/web/src/api/query-keys.ts` (`closures` key)
- Test: extend `handlers.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // client.ts (alphabetical, after bookings)
  closures: {
    list: () => get<Closure[]>("/closures"),
    create: (input: ClosureInput) => post<Closure>("/closures", input),
    remove: (id: ID) => del(`/closures/${enc(id)}`),
  },
  // query-keys.ts
  closures: ["closures"] as const,
  ```
- Handler semantics: GET any role; POST/DELETE admin (`requireAdmin` → 403 FORBIDDEN for staff, same message as other admin endpoints); POST validates with `closureInputSchema`, `id: newId("cls")`, `createdAt: now`; DELETE unknown id → 404 `NOT_FOUND` `"This closure no longer exists."`; DELETE ok → 204.

- [ ] **Step 1: Write the failing tests** in `handlers.test.ts`:
```ts
it("manages closures", async () => {
  const admin = await login("admin@barberbot.demo", "admin123");
  const staff = await login("staff@barberbot.demo", "staff123");
  const created = await call("POST", "/api/closures", { fromDate: "2030-06-01", toDate: "2030-06-02", reason: "Holiday" }, admin);
  expect(created.status).toBe(201);
  expect((created.body as { id: string }).id).toMatch(/^cls_/);
  expect((await call("POST", "/api/closures", { fromDate: "2030-06-01", toDate: "2030-06-02" }, staff)).status).toBe(403);
  expect((await call("POST", "/api/closures", { fromDate: "2030-06-02", toDate: "2030-06-01" }, admin)).status).toBe(400);
  const list = (await call("GET", "/api/closures", undefined, admin)).body as { id: string }[];
  expect(list.some((c) => (created.body as { id: string }).id === c.id)).toBe(true);
  expect((await call("DELETE", `/api/closures/${(created.body as { id: string }).id}`, undefined, admin)).status).toBe(204);
  expect((await call("DELETE", "/api/closures/cls_none", undefined, admin)).status).toBe(404);
});
```
- [ ] **Step 2: Run to verify it fails** — focused FAIL.
- [ ] **Step 3: Implement** per Interfaces (handler file follows `catalog.ts` style).
- [ ] **Step 4: Run to verify it passes** + full suite + typecheck + lint.
- [ ] **Step 5: Commit** — `feat: closures CRUD endpoint`.

---

### Task 4: Opening hours section + calendar marking

**Files:**
- Modify: `apps/web/src/features/catalog/queries.ts` (`useClosures`, `useCreateClosure`, `useDeleteClosure`), `apps/web/src/features/catalog/opening-hours-page.tsx` (closures section)
- Modify: `apps/web/src/features/bookings/calendar/layout.ts` (`dayColumns`, `weekColumns` gain `closures`), `booking-calendar.tsx` (pass closures), `layout.test.ts`
- Create: `apps/web/src/features/catalog/closures-section.test.tsx`

**Interfaces:**
- Queries (in `catalog/queries.ts`, mirroring `useOpeningHours`):
  ```ts
  export function useClosures() {
    return useQuery({ queryKey: queryKeys.closures, queryFn: api.closures.list });
  }
  export function useCreateClosure() {
    const queryClient = useQueryClient();
    return useMutation({ mutationFn: (input: ClosureInput) => api.closures.create(input), onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.closures }) });
  }
  export function useDeleteClosure() {
    const queryClient = useQueryClient();
    return useMutation({ mutationFn: (id: ID) => api.closures.remove(id), onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.closures }) });
  }
  ```
- Opening hours page: below the weekly-hours editor, an admin-visible section `Hari tutup khusus` → English: heading `"Special closures"` with description `"Whole shop or one barber, for holidays and leave."`; list rows: `${formatDate(from)} – ${formatDate(to)}` (single day renders one date), the barber name or `Whole shop`, the reason (muted); a Delete button per row with the shared `ConfirmDialog`; an `Add closure` button opening a `FormDialog` with `From`/`To` date inputs, an optional barber `Select` (placeholder `Whole shop`), an optional `Reason` input; staff see the existing read-only note pattern instead of the controls.
- Calendar: `dayColumns(date, barbers, openingHours, today, closures)` and `weekColumns(monday, openingHours, picked, today, closures)` (closures last, optional); a column whose date falls inside a closure that applies to it (shop-wide, or its barber) gets `work: []` — `time-grid` already shades it fully.

- [ ] **Step 1: Write the failing tests**
  - `layout.test.ts`: a week with one shop-wide closure and one barber closure → the closed barber's column on that date has `work: []`, other barbers keep their work; a column outside the closure keeps work.
  - `closures-section.test.tsx`: mock `api.closures.list` → one closure + `api.barbers.list`; renders the date range, `Whole shop`, the reason; `vi.spyOn(api.closures, "remove").mockResolvedValue(undefined)` + clicking Delete → confirm → `remove` called with the id. (Mirror the confirm-dialog usage from `services-page`; read it before writing.)
- [ ] **Step 2: Run to verify they fail**.
- [ ] **Step 3: Implement** per Interfaces. `booking-calendar.tsx` reads closures with `useClosures()` and includes them in the pending/error early-returns and passes to both `dayColumns`/`weekColumns`.
- [ ] **Step 4: Run to verify they pass** + full suite + typecheck + lint.
- [ ] **Step 5: Commit** — `feat: closures section on opening hours and closed days on the calendar`.

---

### Task 5: README + full verification

- [ ] **Step 1: README** — Features gains `**Special closures:** block a date or range for the whole shop or one barber; bookings, the calendar and the bot all respect it.` and the Opening-hours bullet gains `plus special closures`.
- [ ] **Step 2: Full verification** — `npm test && npm run lint && npm run typecheck && npm run build`.
- [ ] **Step 3: Commit** — `docs: phase 4 closures`.
