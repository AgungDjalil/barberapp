# BarberBot API contract

The dashboard talks to this API through one typed client (`apps/web/src/api/client.ts`). The request and response types live in `packages/shared` (`domain.ts`, `api.ts`, `schemas.ts`). The mock API (MSW) implements this document in the browser, and `apps/api` (Fastify + Drizzle + SQLite) implements the auth and catalog sections on the server since Phase 5; the remaining sections (customers, bookings and availability, conversations/realtime, stats and simulator) follow in later phases.

## Conventions

- **Base path:** `/api`.
- **Auth:** `POST /auth/login` returns a token. Every other endpoint needs `Authorization: Bearer <token>`. The SSE stream takes the token as `?access_token=` instead, because `EventSource` cannot send headers.
- **Time:** all instants are ISO 8601 strings in UTC, for example `2026-11-12T03:30:00.000Z`. Query dates (`from`, `to`, `date`) are shop-local calendar dates (`YYYY-MM-DD`) in Asia/Jakarta (UTC+7). Weekdays are numbered 0 = Monday to 6 = Sunday.
- **Money:** whole rupiah (IDR) integers, in fields named `priceIdr`.
- **Bodies:** JSON. Successful requests return the resource itself, with no envelope. `DELETE` returns `204 No Content`.
- **Validation:** request bodies are validated with the Zod schemas in `packages/shared/src/schemas.ts`.

## Errors

Every error response has this body:

```json
{ "code": "CONFLICT", "message": "Raka already has a booking from 14:00–14:45. Pick another time or barber.", "fieldErrors": { "startAt": "..." } }
```

`message` is written so the UI can show it as-is. `fieldErrors` appears only on `VALIDATION` errors and is keyed by dotted field path.

| Code | HTTP | When |
|---|---|---|
| `VALIDATION` | 400 | The body or query is invalid, or a referenced id does not exist |
| `UNAUTHORIZED` | 401 | The token is missing or invalid, or the login failed |
| `FORBIDDEN` | 403 | A staff user tried an admin-only action |
| `NOT_FOUND` | 404 | The resource does not exist |
| `CONFLICT` | 409 | The barber is already booked for an overlapping slot, or the item is still in use |
| `INVALID_STATE` | 409 | The action is not allowed in the current status |
| `OUTSIDE_HOURS` | 422 | The booking falls outside opening hours or the barber's working hours |
| `IN_PAST` | 422 | The booking start time has already passed |
| `WINDOW_EXPIRED` | 422 | The staff reply came more than 24 hours after the customer's last message |

## Roles

| Role | Can do |
|---|---|
| `admin` | Everything |
| `staff` | Everything except creating, editing or deleting services and barbers, and changing opening hours. Staff can still read all of these. |

## Endpoints

| Method | Path | Request | Response | Roles | Notes |
|---|---|---|---|---|---|
| POST | `/auth/login` | `LoginInput` | `LoginResponse` | public | 401 on wrong email or password |
| GET | `/auth/me` | | `User` | any | |
| POST | `/auth/logout` | | 204 | any | |
| GET | `/services` | | `Service[]` | any | Includes inactive services |
| POST | `/services` | `ServiceInput` | `Service` (201) | admin | Duration is 15–240 minutes, in 15-minute steps |
| PATCH | `/services/:id` | `Partial<ServiceInput>` | `Service` | admin | |
| DELETE | `/services/:id` | | 204 | admin | 409 `CONFLICT` if any booking uses the service. Turn it off instead. |
| GET | `/barbers` | | `Barber[]` | any | |
| POST | `/barbers` | `BarberInput` | `Barber` (201) | admin | `hours` is 7 `DayHours` entries, Monday to Sunday |
| PATCH | `/barbers/:id` | `Partial<BarberInput>` | `Barber` | admin | |
| DELETE | `/barbers/:id` | | 204 | admin | 409 `CONFLICT` if the barber has current or upcoming pending or confirmed bookings. Past bookings keep their barberId. |
| GET | `/faq` | | `FaqEntry[]` | any | |
| POST | `/faq` | `FaqInput` | `FaqEntry` (201) | any | `keywords` is what the bot matches against |
| PATCH | `/faq/:id` | `Partial<FaqInput>` | `FaqEntry` | any | |
| DELETE | `/faq/:id` | | 204 | any | |
| GET | `/opening-hours` | | `WeeklyHours` | any | |
| PUT | `/opening-hours` | `WeeklyHours` | `WeeklyHours` | admin | Replaces all 7 days |
| GET | `/customers` | `?search` | `Customer[]` | any | Matches on name or phone. Sorted by name. |
| POST | `/customers` | `CustomerInput` | `Customer` (201) | any | For walk-ins created by staff. `phone` optional. |
| GET | `/customers/:id` | | `Customer` | any | |
| GET | `/bookings` | `?from&to&barberId&status&customerId` | `Booking[]` | any | Sorted by `startAt` |
| POST | `/bookings` | `BookingInput` | `Booking` (201) | any | Status starts as `confirmed`. See Booking rules. |
| PATCH | `/bookings/:id` | `Partial<BookingInput>` | `Booking` | any | Only for `pending` and `confirmed` bookings. Same rules as create. |
| POST | `/bookings/:id/status` | `{ status }` | `Booking` | any | See Booking rules for allowed changes |
| GET | `/availability` | `?serviceId&date&barberId&excludeBookingId` | `AvailabilityResponse` | any | Free start times. If `barberId` is omitted, covers every barber. |
| GET | `/closures` | | `Closure[]` | any | Special closed days, whole shop or one barber. |
| POST | `/closures` | `ClosureInput` | `Closure` (201) | admin | Whole-shop when `barberId` is absent. |
| DELETE | `/closures/:id` | | 204 | admin | |
| GET | `/conversations` | `?status&search` | `ConversationListItem[]` | any | Newest activity first. Search matches name, phone and message text. |
| GET | `/conversations/:id` | | `ConversationListItem` | any | |
| POST | `/conversations/:id/takeover` | | `Conversation` | any | Status `bot` → `human`. 409 if the conversation is closed. |
| POST | `/conversations/:id/return-to-bot` | | `Conversation` | any | Status `human` → `bot` |
| GET | `/conversations/:id/messages` | | `Message[]` | any | Oldest first |
| POST | `/conversations/:id/messages` | `StaffReplyInput` | `Message` (201) | any | Status must be `human` (409 otherwise). 422 `WINDOW_EXPIRED` if the customer's last message is more than 24 hours old. |
| GET | `/conversations/:id/events` | `?access_token` | SSE stream | any | Events `message` (a `Message`) and `status` (`{ status }`). In mock mode, timers stand in for this stream. |
| GET | `/simulator/session` | | `SimulatorSession` | any | The demo customer's conversation, created on first use. Mock and demo only. |
| POST | `/simulator/messages` | `SimulatorMessageInput` | `SimulatorSendResponse` (201) | any | Sends a message as the customer and returns the bot's replies. No replies while the chat is with a human. A closed chat reopens with the bot. Bookings the bot makes start as `pending`. Asks for the address and creates a home booking when the customer requests a home service. Mock and demo only. |
| GET | `/stats/overview` | | `StatsOverview` | any | |
| GET | `/stats/revenue` | `?from&to` | `RevenueStats` | any | Revenue counts completed bookings at the service's current price. |

## Booking rules

These rules are enforced on create and edit, and by the availability endpoint.

1. A booking starts on a 15-minute step and lasts as long as its service.
2. The whole slot must fall inside the shop's opening hours for that weekday, and inside the barber's working hours for that weekday.
3. A barber cannot have two overlapping bookings. Pending, confirmed and completed bookings block their slot. Cancelled bookings free it. Back-to-back bookings are allowed.
4. A new start time cannot be in the past.
5. Status changes: `pending` → `confirmed` or `cancelled`; `confirmed` → `completed` or `cancelled`. `cancelled` and `completed` are final.
6. A closure blocks every start on its dates (whole shop, or the one barber when `barberId` is set) with `OUTSIDE_HOURS`.

## Home service

A booking may be a home visit: optional `visitType: "home"`, `address` and `location { lat, lng }` (shop geocode of the address; `null` if geocoding failed). Absent `visitType` means a shop visit. Slot rules are identical — a home visit blocks the barber exactly like a shop booking. Home bookings are created by the bot when the customer asks for a home service; staff create shop visits.

## Stats definitions

- `bookingsToday`: bookings that start today in shop time and are not cancelled.
- `bookingsThisWeek`: the same count for Monday to Sunday of the current shop week.
- `handoffRate`: of the conversations started in the last 7 days, the share that reached a human.
- `waitingForHuman`: conversations with status `human`, longest waiting first.
- `revenue`: completed bookings starting in the range, priced at the service's current `priceIdr`. `cancelRate = cancelled / (completed + cancelled)` among bookings starting in the range; 0 when there are neither.
