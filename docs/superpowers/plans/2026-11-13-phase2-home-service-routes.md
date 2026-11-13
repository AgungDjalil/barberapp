# Phase 2: Home service + daily route map — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Customers can book a barber to come to their home via WhatsApp; the dashboard gets a Routes page showing the day's home visits on a map with the travel route between them.

**Architecture:** Contract-first: `Booking` gains optional `visitType | address | location` in `packages/shared` (absent = shop visit, so persisted mock stores stay valid). The mock bot collects an address in the Simulator and creates home bookings through `ops.createBooking`; a deterministic fake geocoder pins addresses near the shop. The Routes page renders Leaflet (dynamically imported, lazy chunk) with OSM tiles, an OSRM route line, and a straight-line fallback when the OSRM call fails. UI wraps Leaflet in `lib/map.ts` so tests never touch it.

**Tech Stack:** Existing stack + two approved dependencies: `leaflet` (map + tiles) and nothing else — OSRM is a plain `fetch` to the public demo router. No `react-leaflet`.

**Spec:** Agreed in conversation (brainstorming session, 2026-11-13, approved): both service modes exist (customers come to the shop, or the barber travels); the bot asks for the address; daily route page per barber; v1 has no service-area zones; revenue reports (Phase 3) and shop closures (Phase 4) follow as separate plans.

**Repo conventions for the executor:**
- All commands run from the repo root: `/home/truf-agent/Documents/barberbot`
- Component tests mock `api.*` with `vi.spyOn` inside `QueryClientProvider`; mock-API tests go through MSW's `getResponse` pipeline (`mocks/handlers/handlers.test.ts`).
- Work happens on branch `main` continuing the Phase 1 branch pattern? No — create branch `feat/phase2-home-routes` from current `main` before Task 1, and merge back at the end via superpowers:finishing-a-development-branch.

## Global Constraints

- TypeScript strict, no `any`; `npm run typecheck` (repo root) must pass; `npm run lint` must pass.
- Types, Zod schemas and domain constants live ONLY in `packages/shared/src`; the app and mock handlers import them from `@barberbot/shared`; never redeclare.
- Only `apps/web/src/api/client.ts` calls `fetch` for the API; `lib/osrm.ts` is the only file that calls the OSRM endpoint; no other network calls.
- All user-facing copy in English; times Asia/Jakarta via `lib/time.ts`; prices whole IDR.
- Query keys only from `apps/web/src/api/query-keys.ts`.
- New runtime dependencies allowed in this phase: `leaflet` only (pinned to latest stable 1.x). The rest of the stack must not change.
- Mock handlers return the same error codes/statuses as `docs/api-contract.md`.
- Commit style: `feat: …`, `test: …`, `docs: …`, `fix: …`.

## Review Focus

Failure modes the design implies but task tests could miss — each pinned by a test in the owning task:

1. A persisted pre-Phase-2 booking (no `visitType`) must keep behaving as a shop visit everywhere (calendar, list, details, routes filter). Pinned in Task 5.
2. The agent must not trap the user in the address step: after giving an address, the flow proceeds to service/slots without another prompt; "human"/"admin" during the address step still hands off. Pinned in Task 2.
3. A home booking blocks its barber's slot exactly like a shop booking (no double booking). Pinned in Task 1.
4. OSRM unreachable or malformed → straight-line fallback renders, page never crashes, no unhandled rejection. Pinned in Task 6.
5. The Routes page with zero home visits shows the empty state, not a blank map or error. Pinned in Task 6.

---

### Task 1: Contract — visit fields, shop geo, fake geocoder, `createBooking` visit option

**Files:**
- Modify: `packages/shared/src/domain.ts` (`VisitType`, `GeoPoint`, `SHOP_GEO`, optional Booking fields)
- Modify: `docs/api-contract.md` (Booking shape note + simulator row)
- Create: `apps/web/src/mocks/geocode.ts`
- Modify: `apps/web/src/mocks/ops.ts` (`createBooking` visit option)
- Test: `apps/web/src/mocks/geocode.test.ts`, extend `apps/web/src/mocks/rules.test.ts` (or a new `ops.test.ts`) for the visit option

**Interfaces:**
- Produces (later tasks consume exactly these):
  - `packages/shared/src/domain.ts`:
    ```ts
    export const VISIT_TYPES = ["shop", "home"] as const;
    export type VisitType = (typeof VISIT_TYPES)[number];
    export interface GeoPoint { lat: number; lng: number; }
    export const SHOP_GEO: GeoPoint = { lat: -6.2607, lng: 106.815 }; // Jl. Kemang Raya, South Jakarta
    ```
    `Booking` gains optional fields: `visitType?: VisitType; address?: string; location?: GeoPoint | null;` (absent `visitType` = shop visit).
  - `apps/web/src/mocks/geocode.ts`:
    ```ts
    export function geocode(address: string): GeoPoint
    ```
    Deterministic: FNV-1a hash of the trimmed address drives a deterministic offset of ±0.02° latitude and ±0.03° longitude around `SHOP_GEO`. Never returns null; same input → same output.
  - `ops.ts`: `createBooking(db, input, options)` where options gains an optional third field:
    ```ts
    options: { status: BookingStatus; now: Date; visit?: { address: string; location: GeoPoint | null } | undefined }
    ```
    When `visit` is present the created booking gets `visitType: "home"`, `address`, `location`. Absent → no new fields (shop booking).

- [ ] **Step 1: Write the failing tests**

`geocode.test.ts`:
```ts
import { SHOP_GEO, type GeoPoint } from "@barberbot/shared";
import { describe, expect, it } from "vitest";
import { geocode } from "./geocode";

describe("geocode", () => {
  it("is deterministic and stays near the shop", () => {
    const a = geocode("Jl. Melati XII No. 8, Bangka");
    expect(a).toEqual(geocode("Jl. Melati XII No. 8, Bangka"));
    expect(Math.abs(a.lat - SHOP_GEO.lat)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(a.lng - SHOP_GEO.lng)).toBeLessThanOrEqual(0.03);
  });

  it("maps different addresses to different points", () => {
    expect(geocode("Jl. Melati XII No. 8")).not.toEqual(geocode("Jl. Kenanga Raya No. 21"));
  });
});
```

Visit-option test (new `ops.test.ts` beside `rules.test.ts`, reusing the db-building style of `handlers.test.ts` — a `createSeed(new Date())` db is fine):
```ts
it("creates a home booking with the visit fields and blocks the slot", () => {
  const db = createSeed(new Date());
  const barber = db.barbers[0]!;
  // pick a future day+time inside the barber's hours (same helper approach as handlers.test.ts)
  // create a shop booking first, then assert a second overlapping home booking fails:
  //   createBooking(db, {...same slot...}, { status: "pending", now, visit: { address: "Jl. Kenanga 21", location: geocode("Jl. Kenanga 21") } })
  // expect(result.ok).toBe(false) with a CONFLICT slot error
  // and a non-overlapping home booking succeeds with visitType "home", address, location set
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @barberbot/web -- geocode ops` → FAIL (module missing / no visit support).

- [ ] **Step 3: Implement**

Exact snippets as in Interfaces. `docs/api-contract.md`: add a `## Home service` section after Booking rules:
> A booking may be a home visit: optional `visitType: "home"`, `address` and `location { lat, lng }` (shop geocode of the address; `null` if geocoding failed). Absent `visitType` means a shop visit. Slot rules are identical — a home visit blocks the barber exactly like a shop booking. Home bookings are created by the bot when the customer asks for a home service; staff create shop visits.
Update the simulator row's Notes cell to end with: `Asks for the address and creates a home booking when the customer requests a home service.`

- [ ] **Step 4: Run to verify they pass** — `npm test -w @barberbot/web -- geocode ops` → PASS; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit** — `git add -A && git commit -m "feat: home visit fields, shop geo and fake geocoder"`.

---

### Task 2: Agent home-service flow (Simulator bot)

**Files:**
- Modify: `apps/web/src/mocks/agent.ts`
- Test: `apps/web/src/mocks/agent.test.ts` (extend)

**Interfaces:**
- Consumes: `geocode` (Task 1), `createBooking` visit option (Task 1).
- Produces: `AgentState` gains `home?: { address?: string } | undefined`. New behavior:
  - `HOME_WORDS`: EN `["home service", "home visit", "come to my", "at my place", "my house", "to my home", "home"]`; ID `["home service", "ke rumah", "kerumah", "di rumah", "ke tempat saya", "ke tempatku", "panggil ke"]`.
  - When a booking intent is detected (the existing `wantsBooking` branch) and `has(text, HOME_WORDS)`: set `state.home = {}` and reply asking for the address — EN `"Sure, we can come to you. What's the address?"`, ID `"Bisa Kak, kami bisa datang ke tempat Kakak. Alamatnya di mana?"`.
  - When `state.home` is set and `state.home.address` is undefined (the message right after the address question): store the trimmed text as the address, then fall through to the normal flow (ask the service if `state.serviceId` is unset, otherwise `offerSlots`). This fall-through must happen even when the address text contains booking words like "rumah".
  - Hand-off (`HANDOFF`) check stays FIRST, so "human"/"admin" still wins during the address step.
  - On YES in the confirm step, when `state.home?.address` is set: `createBooking(..., { status: "pending", now, visit: { address: state.home.address, location: geocode(state.home.address) } })`, and the success reply changes to — EN: `Booked! ${longDate(booking.startAt, lang)} at ${formatTime(booking.startAt)}. ${barberName(db, booking.barberId)} will come to ${booking.address}. Our team will confirm shortly.` — ID: `Booking dibuat! ${longDate(booking.startAt, lang)} jam ${formatTime(booking.startAt)}. ${barberName(db, booking.barberId)} akan datang ke ${booking.address}. Tim kami akan segera mengonfirmasi.`
  - After a successful booking, reset `state.home` (the idle state reset already does this).

- [ ] **Step 1: Write the failing tests** in `agent.test.ts` following its existing style (a small `MockDb` fixture, `runAgent(db, conversation, text, now)`):
```ts
it("asks for the address when the customer wants a home service", () => {
  const result = runAgent(db, conversation, "Mau potong rambut, tapi ke rumah ya", now);
  expect(result.replies[0]).toMatch(/alamat|address/i);
  expect(result.booking).toBeNull();
});

it("collects the address, then offers slots", () => {
  runAgent(db, conversation, "Book a haircut at my place", now);
  const next = runAgent(db, conversation, "Jl. Melati XII No. 8, Bangka", now);
  expect(next.replies.join(" ")).toMatch(/free times|Jam kosong/);
});

it("books a home visit with address and geocoded location on yes", () => {
  runAgent(db, conversation, "I want a haircut at home tomorrow at 2pm", now);
  runAgent(db, conversation, "Jl. Kenanga Raya No. 21", now);   // address step
  const offer = runAgent(db, conversation, "14:00", now);       // picks a slot -> confirm message
  expect(offer.replies.join(" ")).toMatch(/confirm|Konfirmasi/);
  const done = runAgent(db, conversation, "yes", now);
  expect(done.booking?.visitType).toBe("home");
  expect(done.booking?.address).toBe("Jl. Kenanga Raya No. 21");
  expect(done.booking?.location).toEqual(geocode("Jl. Kenanga Raya No. 21"));
  expect(done.replies[0]).toMatch(/come to|akan datang ke/);
});

it("still hands off when the user types human during the address step", () => {
  runAgent(db, conversation, "haircut at my place please", now);
  const result = runAgent(db, conversation, "human", now);
  expect(result.handoff).toBe(true);
});
```
(Adjust slot fixtures so the picked time exists; reuse whatever helper the file already has.)

- [ ] **Step 2: Run to verify they fail** — `npm test -w @barberbot/web -- agent.test` → FAIL.

- [ ] **Step 3: Implement** per Interfaces (insert the address step between the hand-off check and the confirm step in `runAgent`; the address-collection branch must run BEFORE the "3. Booking details" parsing so the address text is not eaten by service/date matchers).

- [ ] **Step 4: Run to verify they pass** — focused test PASS; `npm run typecheck` PASS.

- [ ] **Step 5: Commit** — `feat: bot collects the address for home service bookings`.

---

### Task 3: Seed home bookings + full-flow mock test

**Files:**
- Modify: `apps/web/src/mocks/seed.ts`
- Test: `apps/web/src/mocks/handlers/handlers.test.ts` (extend the seed-count test + one end-to-end simulator flow)

**Interfaces:**
- Consumes: `geocode` + visit option (Task 1).
- Produces: the seed contains home bookings this week (at least 1 today, at least 3 total) with `visitType: "home"`, a plausible South Jakarta street address, and `location` from `geocode(address)`.

- [ ] **Step 1: Write the failing tests**

In the existing "seeds the expected amounts of data" test, add:
```ts
const all = (await call("GET", "/api/bookings", undefined, token)).body as Booking[];
const homes = all.filter((b) => b.visitType === "home");
expect(homes.length).toBeGreaterThanOrEqual(3);
expect(homes.every((b) => b.address && b.location && b.location.lat < -6 && b.location.lng > 106)).toBe(true);
```

New end-to-end test through the real MSW pipeline (Simulator → bot → booking):
```ts
it("books a home visit through the simulator", async () => {
  const token = await login("admin@barberbot.demo", "admin123");
  await call("POST", "/api/simulator/messages", { text: "Book a haircut at my place tomorrow" }, token);
  await call("POST", "/api/simulator/messages", { text: "Jl. Cempaka Putih No. 4, Bangka" }, token);
  const bookingsBefore = ((await call("GET", "/api/bookings?status=pending", undefined, token)).body as Booking[]).length;
  // pick a free time from the bot's offer, then confirm yes
  // (parse the offered times out of the second reply text, send one, send "yes")
  const bookings = (await call("GET", "/api/bookings?status=pending", undefined, token)).body as Booking[];
  expect(bookings.length).toBe(bookingsBefore + 1);
  const home = bookings.find((b) => b.visitType === "home");
  expect(home?.address).toBe("Jl. Cempaka Putih No. 4, Bangka");
  expect(home?.location).toBeTruthy();
});
```
(Parse offered times from the bot reply text the same way the agent test does; if the file has no such helper, extract the time with the same regexes used by `agent.test.ts`.)

- [ ] **Step 2: Run to verify they fail** — `npm test -w @barberbot/web -- handlers.test` → FAIL (no home bookings seeded).

- [ ] **Step 3: Implement** — in `seed.ts`, extend `addBooking` with a home variant: an `addHomeBooking(date)` helper that picks a barber/day/service like the shop one, uses a fixed address from a small list (e.g. `"Jl. Melati XII No. 8, Bangka"`, `"Jl. Kenanga Raya No. 21, Bangka"`, `"Jl. Cempaka Putih No. 4, Mampang"`), sets `visitType: "home"`, `address`, `location: geocode(address)`, and calls `checkSlot` with `allowPast: true` like the shop helper. Schedule: 1–2 per week including today (call `addHomeBooking(today)` and `addHomeBooking(addDays(monday, 2 or 3))`), so the Routes page has data immediately.

- [ ] **Step 4: Run to verify they pass** — `npm test -w @barberbot/web -- handlers.test` → PASS; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit** — `feat: seed home service bookings`.

---

### Task 4: Booking UI marks home visits

**Files:**
- Modify: `apps/web/src/features/bookings/calendar/time-grid.tsx` (block + aria-label)
- Modify: `apps/web/src/features/bookings/booking-list.tsx` (table + phone card)
- Modify: `apps/web/src/features/bookings/booking-details-dialog.tsx` (Address row)
- Test: extend `apps/web/src/features/bookings/calendar/booking-calendar.test.tsx`

**Interfaces:**
- Consumes: optional `Booking.visitType/address` (Task 1).
- Produces: a shared tiny helper in `booking-list.tsx` or reused inline — for a home booking:
  - Calendar block: a `House` icon (lucide-react) before the customer name, 3.5-size, `shrink-0`; `aria-label` gains `, home visit at <address>` when `visitType === "home"`.
  - List table: in the Customer cell, under the name, home bookings show the address in `text-xs text-muted-foreground truncate` prefixed by the `House` icon; phone line keeps its place (phone may be empty for bot-created home customers — render the address line INSTEAD of the phone line when `visitType === "home"`). Phone card: same address line.
  - Details dialog: when `booking.visitType === "home"`, add a row `["Address", booking.address ?? "—"]` right after Barber; plus the label `"Home visit"` appended to the dialog title's status badge line (small muted text).

- [ ] **Step 1: Write the failing test** in `booking-calendar.test.tsx` following its existing style: render the calendar with one booking fixture that has `visitType: "home", address: "Jl. Melati XII No. 8"` and one without; assert the home block's `aria-label` contains `home visit at Jl. Melati XII No. 8` and the shop one does not contain "home visit".

- [ ] **Step 2: Run to verify it fails** — `npm test -w @barberbot/web -- booking-calendar.test` → FAIL.

- [ ] **Step 3: Implement** per Interfaces (all three UI files; keep the changes minimal and typed — `b.visitType === "home"` narrowing, no `any`).

- [ ] **Step 4: Run to verify it passes** — focused test PASS; `npm run typecheck` PASS; `npm run lint` PASS.

- [ ] **Step 5: Commit** — `feat: mark home visits in the calendar, list and details`.

---

### Task 5: Routes page (map + list)

**Files:**
- Create: `apps/web/src/lib/osrm.ts` (+ `osrm.test.ts`)
- Create: `apps/web/src/lib/map.ts` (Leaflet wrapper, dynamically imports leaflet)
- Create: `apps/web/src/features/routes/routes-page.tsx`
- Create: `apps/web/src/features/routes/routes-page.test.tsx`
- Modify: `apps/web/src/router.tsx` (route `/routes`), `apps/web/src/components/layout/nav-items.ts` (nav item), `apps/web/package.json` (leaflet dep)
- Test: `routes-page.test.tsx`

**Interfaces:**
- Consumes: `useBookings({ from, to })` (`features/bookings/queries.ts`), `barbersApi.useList()`, `formatTime`, `SHOP_GEO`.
- Produces:
  - `apps/web/src/lib/osrm.ts`:
    ```ts
    import type { GeoPoint } from "@barberbot/shared";
    /** OSRM route polyline for the points in order, or null when the service fails. */
    export async function fetchRouteGeometry(points: GeoPoint[]): Promise<GeoPoint[] | null>
    ```
    `fetch` to `https://router.project-osrm.org/route/v1/driving/{lng},{lat};…?overview=full&geometries=geojson` with an `AbortController` timeout of 5 s; maps the GeoJSON `[lng, lat][]` to `GeoPoint[]`; any error/malformed shape → `null`.
  - `apps/web/src/lib/map.ts`:
    ```ts
    import type { GeoPoint } from "@barberbot/shared";
    export interface RouteMap {
      addMarker(point: GeoPoint, label: string): void;
      addStraightSegments(points: GeoPoint[]): void;
      addPolyline(points: GeoPoint[]): void;
      fit(): void;
      destroy(): void;
    }
    /** Dynamically imports leaflet (and its CSS) so it only ships in the Routes chunk. */
    export async function createRouteMap(el: HTMLElement): Promise<RouteMap>
    ```
    OSM tiles `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`, attribution `© OpenStreetMap contributors`; initial view centered on `SHOP_GEO` zoom 13; `fit()` fits the markers (or keeps the initial view when none).
  - Routes page: `PageHeader` `"Routes"` / `"Home visits for the day, in visiting order."`; toolbar with a date `Input type="date"` (default `shopToday()`) and a barber `Select` (default first barber); bookings via `useBookings({ from: date, to: date })` filtered to `b.visitType === "home" && b.status !== "cancelled"`, sorted by `startAt`; side panel list rows: time (`formatTime`, tabular), customer name, service name, address (muted, truncate). Map div `h-[26rem] rounded-lg border` with `aria-label`. When ≥ 2 visits: call `fetchRouteGeometry(points)`; on a non-null result `addPolyline(route)`, otherwise `addStraightSegments(points)`; always `addMarker` per visit with label `` `${formatTime(b.startAt)} · ${customerFirstName}` `` and `fit()`. Zero visits → `<EmptyState title="No home visits on this day." description="Home visits appear when customers ask the bot for a home service." />` (no map rendered).
  - Nav: `Route` icon from lucide-react, item `{ to: "/routes", label: "Routes", icon: Route }` in "Daily work" after Bookings. Router: `{ path: "routes", lazy: … RoutesPage }`.

- [ ] **Step 1: Write the failing tests**

`osrm.test.ts` (unit, mock `globalThis.fetch`):
```ts
it("maps OSRM GeoJSON to GeoPoints and returns null on failure", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
    routes: [{ geometry: { coordinates: [[106.81, -6.26], [106.82, -6.27]] } }],
  }), { status: 200 }));
  await expect(fetchRouteGeometry([{ lat: -6.26, lng: 106.81 }, { lat: -6.27, lng: 106.82 }]))
    .resolves.toEqual([{ lat: -6.26, lng: 106.81 }, { lat: -6.27, lng: 106.82 }]);
  vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  await expect(fetchRouteGeometry([{ lat: -6.26, lng: 106.81 }])).resolves.toBeNull();
});
```

`routes-page.test.tsx` (component; `vi.mock("@/lib/map", () => ({ createRouteMap: vi.fn(async () => fakeMap) }))` where `fakeMap` records calls; `vi.mock("@/lib/osrm", ...)` returning a fixed polyline for the route test, `null` for the fallback test):
```tsx
it("renders the visit list in visiting order and pins markers", async () => {
  vi.spyOn(api.barbers, "list").mockResolvedValue(barbers);
  vi.spyOn(api.bookings, "list").mockResolvedValue([homeAt11, shopAt9, homeAt10]);
  renderPage();
  const items = await screen.findAllByRole("listitem");
  expect(items[0]).toHaveTextContent("10:00");       // home visits only, sorted
  expect(await screen.findByText("Jl. Melati XII No. 8")).toBeInTheDocument();
  expect(fakeMap.addMarker).toHaveBeenCalledTimes(2);
  expect(fakeMap.addPolyline).toHaveBeenCalled();     // osrm mocked to a polyline
});

it("falls back to straight segments when OSRM fails", async () => {
  // …osrm mocked to reject; expect addStraightSegments toHaveBeenCalledWith(2 points) and no addPolyline
});

it("shows the empty state when the day has no home visits", async () => {
  vi.spyOn(api.bookings, "list").mockResolvedValue([shopAt9]);
  renderPage();
  expect(await screen.findByText("No home visits on this day.")).toBeInTheDocument();
  expect(createRouteMap).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run to verify they fail** — `npm test -w @barberbot/web -- osrm routes-page` → FAIL (modules missing).

- [ ] **Step 3: Implement** per Interfaces. `npm install leaflet` (runtime dep) and `npm i -D @types/leaflet` (dev dep) — the ONLY dependency changes of this phase. `lib/map.ts` must `await import("leaflet")` and `await import("leaflet/dist/leaflet.css")` so Leaflet stays out of the main bundle. The map div gets `ref`; `createRouteMap` runs in a `useEffect` guarded on the filtered visits; `destroy()` on cleanup and on filter changes. Handle the page unmounting mid-`createRouteMap` (an `alive` flag: if unmounted before the dynamic import resolves, `destroy()` immediately).

- [ ] **Step 4: Run to verify they pass** — `npm test -w @barberbot/web -- osrm routes-page` → PASS; `npm run typecheck && npm run lint` → PASS.

- [ ] **Step 5: Commit** — `feat: routes page with the daily home-visit map`.

---

### Task 6: README, simulator examples, full verification

**Files:**
- Modify: `README.md`, `apps/web/src/features/simulator/simulator-page.tsx`

- [ ] **Step 1: Update the README** — Features gains: `**Routes:** the day's home visits on a map, in visiting order, with the route between them (falls back to straight lines offline).` The Simulator feature bullet gains: `It also books home visits — it asks for the address and the visit shows up on the Routes page.` Simulator page `EXAMPLES`: replace `"Is there parking?"` with `"Mau potong di rumah besok sore"` and add `"I'd like a home visit on Friday"` after the beard-trim example; the "What happens" list gains: `Ask for a home service and the bot takes the address; the visit appears on the Routes page.`

- [ ] **Step 2: Full verification** — `npm test && npm run lint && npm run typecheck && npm run build`; confirm the build writes a separate leaflet chunk (not in `index-*.js`).

- [ ] **Step 3: Commit** — `docs: phase 2 home service and routes`.
