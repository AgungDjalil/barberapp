# BarberBot

Admin dashboard for **BarberBot**, a WhatsApp AI booking agent for a fictional barbershop in Jakarta. Staff use it to watch the bot's conversations, take over when a customer needs a human, manage bookings, and keep the shop's services, barbers, FAQ and opening hours up to date.

This is a portfolio project. The dashboard runs against a mock API in the browser ([Mock Service Worker](https://mswjs.io)), so it works as a static demo. A Fastify backend (`apps/api`, Drizzle + SQLite) already implements the auth + catalog endpoints of the same contract ([`docs/api-contract.md`](docs/api-contract.md)); the customers, bookings and availability, conversations/realtime, stats and simulator endpoints come in later phases. The dashboard still uses the mock API until the integration phase.

## Screenshots

| Home | Conversations |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Conversations](docs/screenshots/conversations.png) |

| Bookings | Simulator |
|---|---|
| ![Bookings](docs/screenshots/bookings.png) | ![Simulator](docs/screenshots/simulator.png) |

## Features

- **Home:** bookings today and this week, the handoff rate, today's schedule, a bookings-per-day chart for the week, and the chats waiting for a human.
- **Conversations:** filter by status, search, and read a WhatsApp-style thread with bot, customer and staff messages styled differently. Staff can take over, reply and return the chat to the bot. Replying is turned off, with an explanation, when the customer's last message is more than 24 hours old (WhatsApp's rule).
- **Bookings:** a calendar with a day view (one column per barber) and a week view, plus the list. Click an empty slot to add a booking, click a booking for details and status changes, or drag it to another time or barber. Filter by barber and status. The form shows free and busy times and explains conflicts.
- **Customers:** search everyone who ever messaged the shop, open one to see their booking history, export the list as CSV.
- **Services, Barbers, FAQ, Opening hours:** full create, edit and delete with validation, plus special closures.
- **Reports:** revenue for a week or month by barber and service, with the cancel rate, exportable as CSV. Revenue comes from completed bookings.
- **Routes:** the day's home visits on a satellite map (Esri World Imagery), in visiting order, with the route between them (falls back to straight lines offline).
- **Special closures:** block a date or range for the whole shop or one barber; bookings, the calendar and the bot all respect it.
- **Simulator:** a phone-style chat where you play the customer (click an example to send it). A scripted bot answers in English or Indonesian, checks real availability, books after you confirm, and hands off on "human" or "admin". It also books home visits — it asks for the address and the visit shows up on the Routes page.
- **Quick search:** `Ctrl`/`⌘` + `K` jumps to any page or customer. The browser tab title shows how many chats wait for staff.
- **Dark mode:** toggle in the sidebar; follows the system setting until you choose.
- **Roles:** admin can do everything. Staff can do everything except manage barbers, services and opening hours, which they see read-only.

Every list has loading, empty and error states. Destructive actions ask first, and results show as toasts. Prices are in IDR and all times are in Asia/Jakarta (WIB), whatever the viewer's timezone.

## Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@barberbot.demo` | `admin123` |
| Staff | `staff@barberbot.demo` | `staff123` |

They are also shown on the login page.

## Run it

Requires Node.js 22.22 or later.

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts, run from the repository root:

| Command | What it does |
|---|---|
| `npm run dev:api` | Starts the API at http://localhost:3000 (`apps/api`) |
| `npm run lint` | ESLint (typescript-eslint strict) |
| `npm run typecheck` | `tsc` for all workspaces |
| `npm test` | Vitest: booking rules, formatting, mock API, agent script, calendar layout, booking calendar, booking form, reply box + API auth, catalog routes, database/seed, error mapping |
| `npm run build` | Production build into `apps/web/dist`, mocks enabled |
| `npm run preview` | Serves the production build at http://localhost:4173 |

The dashboard still talks to the mock API in the browser (`VITE_USE_MOCKS`) — it does not call `apps/api` yet; wiring it up comes in a later phase.

## Stack

- npm workspaces: `apps/web` (the dashboard), `apps/api` (Fastify, Drizzle, SQLite backend) and `packages/shared` (API types and Zod schemas).
- React 19, TypeScript (strict, no `any`), Vite, React Router.
- TanStack Query for server state. React Hook Form with Zod for forms.
- Tailwind CSS with shadcn/ui components. One accent colour (teal `#0F766E`), one type scale and one spacing scale, defined as tokens in `apps/web/src/index.css`.
- Mock Service Worker for the mock API. Vitest and Testing Library for tests.

## How it fits together

```
packages/shared/src/      domain types, request/response types, Zod schemas
apps/api/src/             Fastify backend implementing docs/api-contract.md
apps/web/src/
  api/client.ts           the only code that calls fetch; every page uses it
  api/realtime.ts         subscribeToConversation(id, onEvent)
  api/config.ts           reads VITE_USE_MOCKS and VITE_API_BASE_URL
  mocks/                  the mock backend (store, seed, rules, agent, handlers)
  features/               one folder per screen
  components/             shared UI; components/ui is generated by shadcn
  lib/                    time, formatting, helpers
docs/api-contract.md      every endpoint, error code and rule
```

### How the mock works

When `VITE_USE_MOCKS=true`, `main.tsx` starts a service worker before rendering. The worker intercepts every request to `/api/*` and answers it from `src/mocks/handlers`, so the app makes real HTTP requests and nothing in the pages knows it is talking to a mock.

- **Store:** `mocks/store.ts` keeps one in-memory database and saves it to `localStorage` after every change. Storage errors are caught, so private windows still work for the session.
- **Seed:** `mocks/seed.ts` builds the data relative to today: 5 services, 3 barbers, 8 FAQ entries, opening hours, 12 customers (plus one for the Simulator), about 30 bookings this week and next, and 10 conversations in English and Indonesian covering all three statuses. The seed is rebuilt when a new week starts, which also discards that week's edits, so "this week" always has data. To reset sooner, clear the site's storage.
- **Rules:** `mocks/rules.ts` enforces the domain rules as pure functions: no double booking per barber, the slot lasts as long as the service, it must fit inside opening hours and the barber's hours, it can't start in the past, and status changes follow the lifecycle. The handlers return the same error codes the real API will.
- **Agent:** `mocks/agent.ts` is the Simulator's scripted bot. It matches keywords in English and Indonesian, lists services and hours, answers FAQ entries, offers free slots from the rules above, creates a pending booking after "yes", and hands off on "human" or "admin".
- **Live updates:** in mock mode, `subscribeToConversation` polls with timers and emits only new messages and status changes. When staff reply to a seeded customer, that customer answers a few seconds later, so you can watch the thread update.
- **Latency:** handlers wait 150–450 ms, so loading states are visible.

### Point it at a real API

1. Implement the endpoints in [`docs/api-contract.md`](docs/api-contract.md). Types and Zod schemas can be imported from `packages/shared`.
2. Set the env vars, for example in `apps/web/.env.local`:
   ```
   VITE_USE_MOCKS=false
   VITE_API_BASE_URL=https://api.example.com/api
   ```
   With mocks off, the mock code is never loaded.
3. Live updates switch to Server-Sent Events on `GET /conversations/:id/events?access_token=<token>`. That code is already in `src/api/realtime.ts`, the only file that deals with the transport. The server sends `message` events (a `Message`) and `status` events (`{ "status": "human" }`).
4. Allow the dashboard's origin in the API's CORS settings, or serve both from one origin.

## Deploy the static demo

`npm run build` writes a static site to `apps/web/dist` with mocks enabled (see `apps/web/.env.production`). Upload that folder to any static host. Two things to check on your host:

- **SPA fallback:** routes like `/bookings` are handled in the browser, so the host must serve `index.html` for unknown paths. On Netlify, use a `_redirects` rule `/* /index.html 200`. On Vercel, use a rewrite to `/index.html`. On GitHub Pages, copy `index.html` to `404.html`.
- **Subpath hosting:** to serve under a subpath such as `/barberbot/`, build with `npx vite build --base=/barberbot/` from `apps/web`. The router and the service worker both use Vite's base URL.

`mockServiceWorker.js` must stay at the root of the deployed folder (or of the base path).

## Notes

- The booking form only offers existing customers, because customers are created when they message the shop on WhatsApp. In the demo, the Simulator plays that role.
- Walk-in bookings create an anonymous customer named "Walk-in · <date>"; rename later is out of scope.
- Bookings created by staff start as `confirmed`. Bookings created by the bot start as `pending` for staff to confirm.
- TypeScript is pinned to 6.0 because typescript-eslint does not support 7.x yet.
