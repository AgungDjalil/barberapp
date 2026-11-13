# Phase 3: Revenue reports — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Reports page showing revenue per barber and per service, totals and cancel rate for a week or month, computed by the API from booking data.

**Architecture:** Contract-first again: `GET /stats/revenue?from&to` returns aggregates computed over bookings starting in the range (revenue counts `completed` bookings at the service's current price; `cancelRate = cancelled / (completed + cancelled)`). The page renders three stat cards and two pure-CSS bar charts (no chart library), with This week / This month presets plus previous/next navigation, all in shop time.

**Tech Stack:** Existing stack; no new dependencies.

**Spec:** Agreed in conversation (brainstorming, 2026-11-13, approved): omzet per hari/minggu per barber & layanan, tingkat cancel; omzet dihitung dari booking `completed` saja; chart bar CSS murni; kontrak baru `GET /stats/revenue?from&to`. No no-show status in v1.

**Repo conventions for the executor:**
- Commands from the repo root; component tests mock `api.*` with `vi.spyOn`; mock-API tests through the MSW `getResponse` pipeline.
- Branch `feat/phase3-reports` from current `main`; merge back at the end.

## Global Constraints

Same as Phase 2 (TypeScript strict no `any`; shared package is the single source of types; only `client.ts` fetches the API; English copy; Asia/Jakarta via `lib/time`; query keys from `query-keys.ts`; no new runtime dependencies; contract-consistent error codes; conventional commits).

## Review Focus

1. Revenue is `completed` bookings only — `pending`/`confirmed`/`cancelled` contribute zero revenue. Pinned in Task 1.
2. `cancelRate` is 0 (not NaN) when the range has no completed or cancelled bookings. Pinned in Task 1.
3. Empty range → the page shows the empty state, not zero-height bars or an error. Pinned in Task 2.
4. A range crossing years (e.g. December → January) computes correctly in shop time. Pinned in Task 2 (month helpers).

---

### Task 1: Contract — `RevenueStats`, `GET /stats/revenue` handler, docs

**Files:**
- Modify: `packages/shared/src/api.ts` (`RevenueQuery`, `RevenueSlice`, `RevenueStats`)
- Modify: `apps/web/src/api/client.ts` (`stats.revenue`)
- Modify: `apps/web/src/api/query-keys.ts` (`revenue(query)`)
- Modify: `apps/web/src/mocks/handlers/conversations.ts` (handler next to `stats/overview`)
- Modify: `docs/api-contract.md` (endpoint row + Stats definitions)
- Test: `apps/web/src/mocks/handlers/handlers.test.ts`

**Interfaces:**
- Produces (Task 2 consumes exactly):
  ```ts
  // packages/shared/src/api.ts
  export interface RevenueQuery { from: ISODate; to: ISODate; }
  export interface RevenueSlice { id: ID; revenueIdr: number; count: number; }
  export interface RevenueStats {
    from: ISODate; to: ISODate;
    totalRevenueIdr: number;
    bookingsCompleted: number;
    bookingsCancelled: number;
    cancelRate: number;
    byBarber: RevenueSlice[];
    byService: RevenueSlice[];
  }
  ```
  - `client.ts`: `stats.revenue: (query: RevenueQuery) => get<RevenueStats>("/stats/revenue", { ...query })` inside the existing `stats` group.
  - `query-keys.ts`: `revenue: (query: RevenueQuery = { from: "", to: "" }) => ["revenue", query] as const`.
  - Handler semantics: auth first; `from`/`to` both required and `DATE`-shaped (`VALIDATION` with fieldErrors otherwise); `from > to` → `VALIDATION` `"The start date must be on or before the end date."`; bookings filtered by `toShopParts(b.startAt).date` within `[from, to]` inclusive; revenue = completed × current service `priceIdr`; `byBarber`/`byService` sorted by `revenueIdr` desc then `id`; `cancelRate = completed+cancelled === 0 ? 0 : cancelled / (completed + cancelled)`.

- [ ] **Step 1: Write the failing tests** in `handlers.test.ts` (existing style):
```ts
it("returns revenue stats for a date range", async () => {
  const token = await login("admin@barberbot.demo", "admin123");
  const bookings = ((await call("GET", "/api/bookings", undefined, token)).body as Booking[]).filter((b) => {
    const d = toShopParts(b.startAt).date;   // import toShopParts from "@/lib/time"
    return d >= shopToday() && d <= addDays(shopToday(), 6);
  });
  const res = await call("GET", `/api/stats/revenue?from=${shopToday()}&to=${addDays(shopToday(), 6)}`, undefined, token);
  expect(res.status).toBe(200);
  const stats = res.body as RevenueStats;
  const completed = bookings.filter((b) => b.status === "completed");
  expect(stats.bookingsCompleted).toBe(completed.length);
  expect(stats.totalRevenueIdr).toBeGreaterThan(0);
  expect(stats.byBarber.reduce((sum, s) => sum + s.revenueIdr, 0)).toBe(stats.totalRevenueIdr);
  expect(stats.cancelRate).toBeGreaterThanOrEqual(0);
  expect(stats.cancelRate).toBeLessThanOrEqual(1);
});

it("validates the revenue range", async () => {
  const token = await login("admin@barberbot.demo", "admin123");
  expect((await call("GET", "/api/stats/revenue", undefined, token)).status).toBe(400);
  expect((await call("GET", `/api/stats/revenue?from=${addDays(shopToday(), 6)}&to=${shopToday()}`, undefined, token)).status).toBe(400);
});
```

- [ ] **Step 2: Run to verify they fail** — `npm test -w @barberbot/web -- handlers.test` → FAIL (no handler; 404 via the catch-all).

- [ ] **Step 3: Implement** per Interfaces. `docs/api-contract.md`: add endpoint row `| GET | /stats/revenue | ?from&to | RevenueStats | any | Revenue counts completed bookings at the service's current price. |` and under Stats definitions: `revenue: completed bookings starting in the range, priced at the service's current priceIdr. cancelRate = cancelled / (completed + cancelled) among bookings starting in the range; 0 when there are neither.`

- [ ] **Step 4: Run to verify they pass** — focused PASS; `npm run typecheck` PASS; full `npm test && npm run lint` PASS.

- [ ] **Step 5: Commit** — `feat: revenue stats endpoint`.

---

### Task 2: Reports page

**Files:**
- Modify: `apps/web/src/lib/time.ts` (`startOfShopMonth`, `endOfShopMonth`) + create `apps/web/src/lib/time.test.ts`
- Create: `apps/web/src/features/reports/reports-page.tsx`
- Create: `apps/web/src/features/reports/reports-page.test.tsx`
- Modify: `apps/web/src/router.tsx` (`/reports`), `apps/web/src/components/layout/nav-items.ts` (item in "Daily work" after Routes, icon `ChartColumn` from lucide-react)

**Interfaces:**
- Consumes: `api.stats.revenue` (Task 1), `queryKeys.revenue(query)`, `formatIdr`, `formatPercent`, `startOfShopWeek`/`addDays` (exist), `Card` (shadcn), `Button`, `EmptyState`/`ErrorState`/`LoadingState`.
- Produces:
  - `lib/time.ts`: `export function startOfShopMonth(date: ISODate): ISODate` and `export function endOfShopMonth(date: ISODate): ISODate` (calendar month containing the shop date; correct across years and leap Februaries).
  - Page: `PageHeader` `"Reports"` / `"Revenue for a week or month, from completed bookings."`; a segmented toggle `This week` / `This month` (aria-pressed) and `Previous` / `Next` buttons (week ±7 days, month ±1 month, via `addDays` and month helpers on the first-of-month); range = `{ from, to }` computed in shop time; `useQuery({ queryKey: queryKeys.revenue(range), queryFn: () => api.stats.revenue(range) })`.
  - Layout: three `Card`s — `Total revenue` (`formatIdr(totalRevenueIdr)`), `Completed bookings` (count), `Cancel rate` (`formatPercent(cancelRate)`); then two sections `Revenue by barber` and `Revenue by service`: one row per slice — label, a CSS bar `h-2.5 rounded-full bg-primary` inside a muted track whose width is `percent = max === 0 ? 0 : round(slice.revenueIdr / max * 100)`%, and `formatIdr(slice.revenueIdr)`; when `bookingsCompleted === 0 && bookingsCancelled === 0` → `<EmptyState title="No completed bookings in this range." description="Revenue counts completed bookings only." />` instead of the cards/charts.

- [ ] **Step 1: Write the failing tests**

`lib/time.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { endOfShopMonth, startOfShopMonth } from "./time";

describe("shop month", () => {
  it("gives the first and last calendar day of the month", () => {
    expect(startOfShopMonth("2026-11-13")).toBe("2026-11-01");
    expect(endOfShopMonth("2026-11-13")).toBe("2026-11-30");
    expect(endOfShopMonth("2026-12-05")).toBe("2026-12-31");
    expect(endOfShopMonth("2028-02-09")).toBe("2028-02-29"); // leap year
    expect(endOfShopMonth("2027-02-09")).toBe("2027-02-28");
  });
});
```

`reports-page.test.tsx` (component, `vi.spyOn(api.stats, "revenue")`):
```tsx
const stats: RevenueStats = {
  from: "2026-11-09", to: "2026-11-15",
  totalRevenueIdr: 300_000, bookingsCompleted: 4, bookingsCancelled: 1, cancelRate: 0.2,
  byBarber: [
    { id: "brb_raka", revenueIdr: 200_000, count: 2 },
    { id: "brb_dimas", revenueIdr: 100_000, count: 2 },
  ],
  byService: [{ id: "svc_cut", revenueIdr: 300_000, count: 4 }],
};

it("shows the totals, cancel rate and revenue bars", async () => {
  vi.spyOn(api.stats, "revenue").mockResolvedValue(stats);
  renderPage();
  expect(await screen.findByText("Rp 300.000")).toBeInTheDocument();
  expect(screen.getByText("4")).toBeInTheDocument();
  expect(screen.getByText("20%")).toBeInTheDocument();
  expect(screen.getByText("Raka Pratama")).toBeInTheDocument();   // resolve names via barbersApi.useList spy
  expect(screen.getByText("Haircut")).toBeInTheDocument();         // via servicesApi.useList spy
  const bars = screen.getAllByTestId(/bar-/);                      // give each bar data-testid={`bar-${slice.id}`}
  expect(bars[0]).toHaveStyle({ width: "100%" });
  expect(bars[1]).toHaveStyle({ width: "50%" });
});

it("shows the empty state when nothing completed or cancelled", async () => {
  vi.spyOn(api.stats, "revenue").mockResolvedValue({ ...stats, totalRevenueIdr: 0, bookingsCompleted: 0, bookingsCancelled: 0, cancelRate: 0, byBarber: [], byService: [] });
  renderPage();
  expect(await screen.findByText("No completed bookings in this range.")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run to verify they fail** — `npm test -w @barberbot/web -- time.test reports-page` → FAIL.

- [ ] **Step 3: Implement** per Interfaces (barber/service names resolved via `barbersApi.useList()` / `servicesApi.useList()`; label falls back to the id when missing).

- [ ] **Step 4: Run to verify they pass** — focused PASS; `npm run typecheck && npm run lint` PASS.

- [ ] **Step 5: Commit** — `feat: reports page with revenue by barber and service`.

---

### Task 3: README + full verification

**Files:** `README.md` (Features gains `**Reports:** revenue for a week or month by barber and service, with the cancel rate. Ometzet comes from completed bookings.`)

- [ ] **Step 1: README bullet** (as above).
- [ ] **Step 2: Full verification** — `npm test && npm run lint && npm run typecheck && npm run build`.
- [ ] **Step 3: Commit** — `docs: phase 3 revenue reports`.
