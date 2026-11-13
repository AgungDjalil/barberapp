# Phase 1: Customers page, nav badges, walk-in bookings — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the missing owner-facing basics: a Customers screen with booking history, live "waiting" badges on the nav, and walk-in bookings that auto-create an anonymous customer.

**Architecture:** Reuse the existing single-client + TanStack Query + MSW-mock pattern. Contract changes land in `packages/shared` first (types + Zod), then the mock handlers, then UI. No new runtime dependencies in this phase.

**Tech Stack:** React 19, TypeScript strict, TanStack Query v5, react-router v8, Zod v4, MSW v3, Vitest + Testing Library.

**Spec:** Agreed in conversation (brainstorming session, 2026-11-13, approved). The full roadmap is: Phase 1 = this plan; Phase 2 = home service + daily route map (Leaflet/OSM/OSRM); Phase 3 = revenue reports; Phase 4 = shop closures. Phases 2–4 get their own plans after this phase ships. Design decisions from the conversation are embedded below.

**Repo conventions for the executor:**
- All commands run from the repo root: `/home/truf-agent/Documents/barberbot`
- Component tests mock `api.*` with `vi.spyOn` (see `booking-form-dialog.test.tsx`); mock-API tests go through MSW's `getResponse` pipeline (see `mocks/handlers/handlers.test.ts`).
- Plans normally live in `docs/superpowers/plans/`; while in plan mode this file is kept outside the repo — copy it to `docs/superpowers/plans/2026-11-13-phase1-customers-badges-walkin.md` during Task 0 so it travels with the repo.

## Global Constraints

- TypeScript strict, no `any`; `npm run typecheck` (repo root) must pass.
- `npm run lint` (typescript-eslint strict) must pass.
- Only `apps/web/src/api/client.ts` calls `fetch`.
- Types, Zod schemas and domain constants live in `packages/shared/src` — the app and mock API import them from `@barberbot/shared`; never redeclare.
- All user-facing copy in English; prices in whole IDR (`priceIdr`); all time handling through `apps/web/src/lib/time.ts` (Asia/Jakarta, UTC+7 fixed offset) — never `Date` local methods or `Intl`.
- Query keys only from `apps/web/src/api/query-keys.ts`.
- Mock handlers return the same error codes/statuses as `docs/api-contract.md`.
- No new runtime dependencies in this phase.
- Commit style follows repo history: `feat: …`, `test: …`, `docs: …`.

## Review Focus

Failure modes the design implies but task tests could miss — each pinned by a test in the owning task:

1. Customers search with no matches → empty state ("No customers found"), never an error screen. Pinned in Task 2.
2. Walk-in customer has `phone: ""` → table shows "—", detail shows "No phone on record", booking-form select label does not break. Pinned in Tasks 2 and 3.
3. Badge queries (stats, pending bookings) fail or are slow → nav renders with no badges, zero crashes. Pinned in Task 4.
4. `POST /customers` without a token → 401, like every other endpoint. Pinned in Task 1.
5. `GET /bookings?customerId=<unknown-id>` → 200 with `[]`, not an error. Pinned in Task 1.

---

### Task 0: Precondition — clean working tree

The repo has uncommitted calendar work (`apps/web/src/features/bookings/calendar/*`, new `use-block-drag.ts`). It must be settled before new work starts.

- [ ] **Step 1: Verify the pending work is green**

Run: `npm test && npm run lint && npm run typecheck`
Expected: all pass.

- [ ] **Step 2: Commit the calendar work**

If Step 1 passed:
```bash
git add apps/web/src/features/bookings/calendar
git commit -m "feat: calendar block drag refactor"
```
If Step 1 failed: STOP and report the failure — do not silently fix unrelated work.

- [ ] **Step 3: Copy this plan into the repo**

```bash
cp /home/truf-agent/.opencode/plan/2026-11-13-phase1-customers-badges-walkin.md docs/superpowers/plans/2026-11-13-phase1-customers-badges-walkin.md
```
(creating `docs/superpowers/plans/` if needed), then commit it: `docs: phase 1 implementation plan`.

---

### Task 1: Contract — `POST /customers` and `customerId` booking filter

**Files:**
- Modify: `packages/shared/src/schemas.ts` (add `customerInputSchema` + `CustomerInput`)
- Modify: `packages/shared/src/api.ts` (`BookingQuery` gains `customerId`)
- Modify: `docs/api-contract.md` (new endpoint row; `GET /bookings` query list)
- Modify: `apps/web/src/mocks/handlers/bookings.ts` (new handler; filter in list)
- Test: `apps/web/src/mocks/handlers/handlers.test.ts`

**Interfaces:**
- Produces: `customerInputSchema` (Zod) and `type CustomerInput = { name: string; phone?: string }` in `packages/shared/src/schemas.ts`; `BookingQuery.customerId?: ID` in `packages/shared/src/api.ts`. Task 5 consumes `CustomerInput`; Tasks 2–3 consume the query filter.
- Mock `Customer` created here always has `phone: ""` when no phone was sent and `id` starting with `cus_`.

- [ ] **Step 1: Write the failing tests**

Append to the `describe("mock API", …)` block in `handlers.test.ts`, matching its existing style (`call`/`login` helpers):

```ts
it("creates a walk-in customer without a phone", async () => {
  const token = await login("staff@barberbot.demo", "staff123");
  const res = await call("POST", "/api/customers", { name: "Budi Santoso" }, token);
  expect(res.status).toBe(201);
  expect(res.body).toMatchObject({ name: "Budi Santoso", phone: "" });
  expect((res.body as { id: string }).id).toMatch(/^cus_/);
});

it("rejects POST /customers without a token", async () => {
  const res = await call("POST", "/api/customers", { name: "Budi Santoso" });
  expect(res.status).toBe(401);
});

it("validates POST /customers", async () => {
  const token = await login("admin@barberbot.demo", "admin123");
  const res = await call("POST", "/api/customers", { name: "" }, token);
  expect(res.status).toBe(400);
  expect(res.body).toMatchObject({ code: "VALIDATION", fieldErrors: { name: expect.any(String) } });
});

it("filters bookings by customerId, returning [] for an unknown id", async () => {
  const token = await login("admin@barberbot.demo", "admin123");
  const customers = (await call("GET", "/api/customers", undefined, token)).body as { id: string }[];
  const customerId = customers[0]?.id ?? "";
  expect(customerId).not.toBe("");
  const bookings = (await call("GET", `/api/bookings?customerId=${customerId}`, undefined, token)).body as Booking[];
  expect(bookings.length).toBeGreaterThan(0);
  expect(bookings.every((b) => b.customerId === customerId)).toBe(true);
  const none = await call("GET", "/api/bookings?customerId=cus_none", undefined, token);
  expect(none.body).toEqual([]);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @barberbot/web -- handlers.test.ts`
Expected: FAIL — new tests error (no handler for POST /api/customers; filter missing).

- [ ] **Step 3: Implement**

In `packages/shared/src/schemas.ts` (after `faqInputSchema`):

```ts
export const customerInputSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "At most 60 characters"),
  phone: z.string().trim().regex(/^\+\d{8,15}$/, "Use E.164 form, e.g. +6281234567890").optional(),
});
export type CustomerInput = z.infer<typeof customerInputSchema>;
```

In `packages/shared/src/api.ts`, add to `BookingQuery`:

```ts
/** Only bookings for this customer. */
customerId?: ID;
```

In `apps/web/src/mocks/handlers/bookings.ts`:
- Import `customerInputSchema` and type `Customer` from `@barberbot/shared`.
- In `GET /bookings`: read `const customerId = q.get("customerId");` and add `(!customerId || b.customerId === customerId)` to the filter chain.
- Add a `POST /customers` handler next to the existing `GET /customers` ones: `authenticate` → `readBody(request, customerInputSchema)` → push `{ id: newId("cus"), name: body.data.name, phone: body.data.phone ?? "", createdAt: new Date().toISOString() }` via `mutate` → `json(customer, 201)`.

In `docs/api-contract.md`:
- Add row: `| POST | /customers | CustomerInput | Customer (201) | any | For walk-ins created by staff. `phone` optional. |`
- Change `GET /bookings` Request cell to `?from&to&barberId&status&customerId`.

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @barberbot/web -- handlers.test.ts` → PASS; then `npm run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/shared docs/api-contract.md apps/web/src/mocks
git commit -m "feat: POST /customers and customerId booking filter"
```

---

### Task 2: Customers list page

**Files:**
- Modify: `apps/web/src/api/query-keys.ts` (add `customer(id)` key)
- Create: `apps/web/src/features/customers/queries.ts`
- Create: `apps/web/src/features/customers/customers-page.tsx`
- Create: `apps/web/src/features/customers/customers-page.test.tsx`
- Modify: `apps/web/src/router.tsx` (route `/customers`)
- Modify: `apps/web/src/components/layout/nav-items.ts` (nav item)
- Modify: `README.md` (feature bullet)

**Interfaces:**
- Consumes: `api.customers.list(query)` (exists), `CustomerQuery` (exists), `queryKeys.customers(query)` (exists).
- Produces:
  - `useCustomers(query: CustomerQuery = {}): UseQueryResult<Customer[]>` — key `queryKeys.customers(query)`, `placeholderData: (prev) => prev` so search typing doesn't flicker.
  - `useCustomer(id: ID): UseQueryResult<Customer>` — key `queryKeys.customer(id)` (added to `query-keys.ts` as `customer: (id: ID) => ["customer", id] as const`), `enabled: Boolean(id)`.
- Reuses `PageHeader`, `ListQueryView`, `Input`, `Table` (shadcn), `formatDate` from `@/lib/format`.

- [ ] **Step 1: Write the failing page test**

`customers-page.test.tsx`, modeled on `booking-form-dialog.test.tsx`. The page renders a `Link`, so wrap in `MemoryRouter` + `Routes`/`Route` (from `react-router`) inside the QueryClientProvider:

```tsx
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/customers"]}>
        <Routes>
          <Route path="/customers" element={<CustomersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
```

```tsx
const customers: Customer[] = [
  { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" },
  { id: "cus_2", name: "Walk-in · 14 Nov 10:00", phone: "", createdAt: "2026-11-14T03:00:00.000Z" },
];

it("renders every customer, showing — for a missing phone", async () => {
  vi.spyOn(api.customers, "list").mockResolvedValue(customers);
  renderPage();
  expect(await screen.findByText("Andi Wijaya")).toBeInTheDocument();
  expect(screen.getByText("Walk-in · 14 Nov 10:00")).toBeInTheDocument();
  expect(screen.getByText("—")).toBeInTheDocument(); // walk-in has no phone
});

it("shows the empty state when nothing matches the search", async () => {
  const list = vi.spyOn(api.customers, "list").mockResolvedValue([]);
  renderPage();
  await screen.findByText("No customers found");
  await user.type(screen.getByLabelText("Search name or phone"), "andi");
  await waitFor(() => expect(list).toHaveBeenLastCalledWith({ search: "andi" }));
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @barberbot/web -- customers-page.test.tsx`
Expected: FAIL — module `./customers-page` does not exist.

- [ ] **Step 3: Implement the page**

`features/customers/customers-page.tsx`:
- `PageHeader` title `"Customers"`, description `"Everyone who has messaged the shop on WhatsApp."`
- Controlled `Input` `aria-label="Search name or phone"` feeding `search` state; `useCustomers({ search })`.
- `ListQueryView` with `empty={{ title: "No customers found", description: "Customers appear when they message the shop on WhatsApp." }}`.
- Table columns: Name (a react-router `Link` to `/customers/:id`), Phone (`c.phone || "—"`), Member since (`formatDate(c.createdAt)`).

`router.tsx`: add after the `bookings` route:
```tsx
{ path: "customers", lazy: () => import("@/features/customers/customers-page").then((m) => ({ Component: m.CustomersPage })) },
```

`nav-items.ts`: import `UsersRound` from `lucide-react`; add to "Daily work" after Bookings: `{ to: "/customers", label: "Customers", icon: UsersRound }`.

`README.md` Features: add bullet `**Customers:** search everyone who ever messaged the shop, open one to see their booking history.`

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -w @barberbot/web -- customers-page.test.tsx` → PASS; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web README.md
git commit -m "feat: customers list page"
```

---

### Task 3: Customer detail page (booking history)

**Files:**
- Create: `apps/web/src/features/customers/customer-detail-page.tsx`
- Create: `apps/web/src/features/customers/customer-detail-page.test.tsx`
- Modify: `apps/web/src/router.tsx` (route `/customers/:id`)

**Interfaces:**
- Consumes: `useCustomer(id)` (Task 2), `useBookings({ customerId: id })` (exists in `features/bookings/queries.ts`), `servicesApi.useList()` / `barbersApi.useList()` (exist), `formatDate`, `formatTimeRange` from `@/lib/format`, `BookingStatusBadge` from `@/components/status-badge`, `ErrorState` from `@/components/states`.

- [ ] **Step 1: Write the failing test**

```tsx
import type { Barber, Booking, Customer, Service } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/api/client";
import { shopDateTimeToIso } from "@/lib/time";
import { CustomerDetailPage } from "./customer-detail-page";

const customer: Customer = { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" };
const services: Service[] = [{ id: "svc_cut", name: "Haircut", durationMinutes: 45, priceIdr: 75_000, active: true }];
const barbers: Barber[] = [{ id: "brb_raka", name: "Raka Pratama", hours: [] }];
const booking: Booking = {
  id: "bkg_1", customerId: "cus_1", serviceId: "svc_cut", barberId: "brb_raka",
  startAt: shopDateTimeToIso("2030-01-07", "11:00"), endAt: shopDateTimeToIso("2030-01-07", "11:45"),
  status: "confirmed", createdAt: "2029-12-01T00:00:00.000Z",
};

function renderPage(props: { id: string }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/customers/${props.id}`]}>
        <Routes>
          <Route path="/customers/:id" element={<CustomerDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CustomerDetailPage", () => {
  it("shows the customer and their bookings", async () => {
    vi.spyOn(api.customers, "get").mockResolvedValue(customer);
    vi.spyOn(api.bookings, "list").mockResolvedValue([booking]);
    vi.spyOn(api.services, "list").mockResolvedValue(services);
    vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
    renderPage({ id: "cus_1" });
    expect(await screen.findByRole("heading", { name: "Andi Wijaya" })).toBeInTheDocument();
    expect(screen.getByText("+6281234567801")).toBeInTheDocument();
    expect(screen.getByText(/Haircut/)).toBeInTheDocument();
    expect(screen.getByText("Raka Pratama")).toBeInTheDocument();
  });

  it("shows 'No phone on record' for a walk-in customer", async () => {
    vi.spyOn(api.customers, "get").mockResolvedValue({ id: "cus_2", name: "Walk-in · Mon, 14 Nov 2026", phone: "", createdAt: "2026-11-14T03:00:00.000Z" });
    vi.spyOn(api.bookings, "list").mockResolvedValue([]);
    renderPage({ id: "cus_2" });
    expect(await screen.findByText("No phone on record")).toBeInTheDocument();
    expect(await screen.findByText("No bookings yet.")).toBeInTheDocument();
  });

  it("shows the API error when the customer is unknown", async () => {
    vi.spyOn(api.customers, "get").mockRejectedValue(new ApiError(404, "NOT_FOUND", "This customer no longer exists."));
    renderPage({ id: "cus_x" });
    expect(await screen.findByText(/no longer exists/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @barberbot/web -- customer-detail-page.test.tsx` → FAIL (module missing).

- [ ] **Step 3: Implement**

`customer-detail-page.tsx`:
- `const { id } = useParams();` → `useCustomer(id ?? "")`; `useBookings({ customerId: id })`; `servicesApi.useList()`; `barbersApi.useList()`.
- Customer query error → `<ErrorState error={customer.error} onRetry={() => void customer.refetch()} />` and stop.
- `PageHeader` title `customer.name`, description `customer.phone || "No phone on record"`.
- A `Card` line: `Member since {formatDate(customer.createdAt)}`.
- Bookings via `ListQueryView` (`empty={{ title: "No bookings yet." }}`), table: Date `formatDate(startAt)`, Time `formatTimeRange(startAt, endAt)`, Service (name via `services.data`), Barber (name via `barbers.data`), Status (`BookingStatusBadge`).

`router.tsx`: add `{ path: "customers/:id", lazy: … CustomerDetailPage }` next to the `/customers` route.

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -w @barberbot/web -- customer-detail-page.test.tsx` → PASS; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat: customer detail page with booking history"
```

---

### Task 4: Nav badges (pending bookings, chats waiting for a human)

**Files:**
- Create: `apps/web/src/components/layout/use-nav-badges.ts`
- Create: `apps/web/src/components/layout/use-nav-badges.test.tsx`
- Modify: `apps/web/src/components/layout/nav-items.ts` (`NavItem.badge`)
- Modify: `apps/web/src/components/layout/app-shell.tsx` (render badge in `Nav`)

**Interfaces:**
- Consumes: `api.stats.overview()` (exists; `StatsOverview.waitingForHuman: ConversationListItem[]`), `api.bookings.list({ status: "pending" })` (exists after Task 1's filter work; status filter already supported), `queryKeys.stats`, `queryKeys.bookings(query)`.
- Produces:
```ts
export interface NavBadges { pendingBookings: number; waitingHuman: number; }
export function useNavBadges(): NavBadges
```
Both queries `refetchInterval: 15_000`. Counts default to `0` while loading or on error.

- [ ] **Step 1: Write the failing test**

`renderHook` from `@testing-library/react`, QueryClientProvider wrapper with `retry: false`:

```tsx
import type { Booking, ConversationListItem, StatsOverview } from "@barberbot/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/api/client";
import { useNavBadges } from "./use-nav-badges";

const listItem = (id: string): ConversationListItem => ({
  id,
  customerId: "cus_1",
  status: "human",
  lastCustomerMessageAt: "2026-11-13T01:00:00.000Z",
  lastMessagePreview: "hello",
  handedOffAt: "2026-11-13T01:30:00.000Z",
  createdAt: "2026-11-13T00:00:00.000Z",
  updatedAt: "2026-11-13T01:30:00.000Z",
  customer: { id: "cus_1", name: "Andi Wijaya", phone: "+6281234567801", createdAt: "2026-10-01T00:00:00.000Z" },
});
const pending: Booking = {
  id: "bkg_1", customerId: "cus_1", serviceId: "svc_cut", barberId: "brb_raka",
  startAt: "2030-01-07T04:00:00.000Z", endAt: "2030-01-07T04:45:00.000Z",
  status: "pending", createdAt: "2029-12-01T00:00:00.000Z",
};
const stats: StatsOverview = { bookingsToday: 1, bookingsThisWeek: 2, handoffRate: 0.1, waitingForHuman: [listItem("cv_1"), listItem("cv_2")] };

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

it("counts pending bookings and human chats", async () => {
  vi.spyOn(api.stats, "overview").mockResolvedValue(stats);
  vi.spyOn(api.bookings, "list").mockResolvedValue([pending]);
  const { result } = renderHook(() => useNavBadges(), { wrapper });
  await waitFor(() => expect(result.current).toEqual({ pendingBookings: 1, waitingHuman: 2 }));
});

it("stays at zero when the queries fail", async () => {
  vi.spyOn(api.stats, "overview").mockRejectedValue(new Error("boom"));
  vi.spyOn(api.bookings, "list").mockRejectedValue(new Error("boom"));
  const { result } = renderHook(() => useNavBadges(), { wrapper });
  await waitFor(() => expect(result.current).toEqual({ pendingBookings: 0, waitingHuman: 0 }));
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -w @barberbot/web -- use-nav-badges.test.tsx` → FAIL (module missing).

- [ ] **Step 3: Implement**

- `nav-items.ts`: `NavItem` gains `badge?: "pendingBookings" | "waitingHuman"`. Conversations item: `badge: "waitingHuman"`. Bookings item: `badge: "pendingBookings"`.
- `use-nav-badges.ts`: exactly the interface above — stats query key `queryKeys.stats`, pending query key `queryKeys.bookings({ status: "pending" })`, both `refetchInterval: 15_000`, counts `?? 0`.
- `app-shell.tsx` `Nav`: `const badges = useNavBadges();` — for an item with `badge`, when `count > 0` render inside the `NavLink` after the label:
```tsx
<Badge variant="secondary" className="ml-auto rounded-full px-2 tabular-nums">{count}</Badge>
```
(`Badge` already imported in `app-shell.tsx`.)

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -w @barberbot/web -- use-nav-badges.test.tsx` → PASS; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat: nav badges for pending bookings and waiting chats"
```

---

### Task 5: Walk-in bookings

**Files:**
- Modify: `apps/web/src/api/client.ts` (`customers.create`)
- Modify: `apps/web/src/api/query-keys.ts` (add `customersAll`)
- Modify: `apps/web/src/features/bookings/queries.ts` (`useCreateCustomer`)
- Modify: `apps/web/src/features/bookings/booking-form-dialog.tsx`
- Modify: `apps/web/src/features/bookings/booking-form-dialog.test.tsx`
- Modify: `README.md` (Notes line)

**Interfaces:**
- Consumes: `customerInputSchema`/`CustomerInput` and the `POST /customers` mock (Task 1).
- Produces:
  - `api.customers.create(input: CustomerInput): Promise<Customer>`
  - `queryKeys.customersAll = ["customers"] as const`
  - `useCreateCustomer(): UseMutationResult<Customer, Error, CustomerInput>` — on success invalidates `queryKeys.customersAll`.
- Form behavior: when "Walk-in" is checked, the customer Select is hidden; on submit the dialog first creates the customer (`name` = the optional typed name, else `Walk-in · <formatted date>`), then creates the booking with the new id.

- [ ] **Step 1: Write the failing tests**

Extend `booking-form-dialog.test.tsx`:

```tsx
it("creates a walk-in customer then the booking", async () => {
  const createCustomer = vi.spyOn(api.customers, "create").mockResolvedValue({ id: "cus_walkin", name: "Walk-in · Mon, 7 Jan 2030", phone: "", createdAt: "" });
  const create = vi.spyOn(api.bookings, "create").mockResolvedValue({ ...booking, id: "bkg_new", customerId: "cus_walkin" });
  const { onClose } = renderDialog({ booking: null });

  await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
  await user.click(screen.getByRole("combobox", { name: "Service" }));
  await user.click(await screen.findByRole("option", { name: /Haircut/ }));
  await user.click(screen.getByRole("combobox", { name: "Barber" }));
  await user.click(await screen.findByRole("option", { name: "Raka Pratama" }));
  await user.clear(screen.getByLabelText("Date"));
  await user.type(screen.getByLabelText("Date"), DATE);
  await waitFor(() => expect(screen.getByText(/1 free time/)).toBeInTheDocument());
  await user.click(screen.getByRole("combobox", { name: "Time" }));
  const listbox = await screen.findByRole("listbox");
  await user.click(within(listbox).getByRole("option", { name: /^11:00$/ }));
  await user.click(screen.getByRole("button", { name: "Create booking" }));

  // formatDate(shopDateTimeToIso(DATE, 12:00)) is "Mon, 7 Jan 2030" (en-GB, Asia/Jakarta).
  await waitFor(() => expect(createCustomer).toHaveBeenCalledWith({ name: "Walk-in · Mon, 7 Jan 2030" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ customerId: "cus_walkin" })));
  expect(onClose).toHaveBeenCalled();
});

it("uses a typed walk-in name when given", async () => {
  const createCustomer = vi.spyOn(api.customers, "create").mockResolvedValue({ id: "cus_walkin", name: "Bu Sari", phone: "", createdAt: "" });
  renderDialog({ booking: null });
  await user.click(await screen.findByRole("checkbox", { name: /Walk-in/ }));
  await user.type(screen.getByLabelText("Walk-in name"), "Bu Sari");
  // Then repeat the same select service / barber / date / free time / submit steps as the test above.
  await waitFor(() => expect(createCustomer).toHaveBeenCalledWith({ name: "Bu Sari" }));
});
```

The existing "shows validation messages" test must still pass with walk-in unchecked ("Pick a customer" still required).

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @barberbot/web -- booking-form-dialog.test.tsx` → FAIL (no checkbox; `api.customers.create` missing).

- [ ] **Step 3: Implement**

- `client.ts`: in `customers` add `create: (input: CustomerInput) => post<Customer>("/customers", input),` (import `CustomerInput` type).
- `query-keys.ts`: add `customersAll: ["customers"] as const,`.
- `bookings/queries.ts`: `useCreateCustomer()` exactly as in Interfaces.
- `booking-form-dialog.tsx`:
  - Schema: `customerId: z.string()` (required-ness moves to a `superRefine`: error `"Pick a customer"` on `customerId` only when `!values.walkIn`); add `walkIn: z.boolean().optional()` and `walkInName: z.string().trim().max(60).optional()`. Default values gain `walkIn: false`.
  - UI: under the Customer `Field`, a `Checkbox` (from `@/components/ui/checkbox`) `aria-label`/label text `Walk-in (no WhatsApp account)`. When checked: hide the customer Select and its `FieldDescription`, show `Input` labelled `Walk-in name` (optional; placeholder `Walk-in · Mon, 7 Jan 2030`, i.e. `formatDate(shopDateTimeToIso(values.date, 12 * 60))`).
  - Submit: `if (values.walkIn) { const customer = await createCustomer.mutateAsync({ name: values.walkInName?.trim() || `Walk-in · ${formatDate(shopDateTimeToIso(values.date, 12 * 60))}` }); customerId = customer.id; }` then save as today. `FormDialog pending={save.isPending || createCustomer.isPending}`.
  - Server `fieldErrors` keyed `customerId` still map to the customer field.
- `README.md` Notes: add `Walk-in bookings create an anonymous customer named "Walk-in · <date>"; rename later is out of scope.`

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @barberbot/web -- booking-form-dialog.test.tsx` → PASS (all tests, old and new).

- [ ] **Step 5: Full verification**

Run from repo root: `npm test && npm run lint && npm run typecheck && npm run build`
Expected: all pass; build writes `apps/web/dist`.

- [ ] **Step 6: Commit**

```bash
git add apps/web README.md
git commit -m "feat: walk-in bookings with auto-created customer"
```
