import { http } from "msw/http";
import { API, fail } from "../http";
import { authHandlers } from "./auth";
import { bookingHandlers } from "./bookings";
import { catalogHandlers } from "./catalog";
import { closureHandlers } from "./closures";
import { conversationHandlers } from "./conversations";
import { simulatorHandlers } from "./simulator";

export const handlers = [
  ...authHandlers,
  ...catalogHandlers,
  ...bookingHandlers,
  ...closureHandlers,
  ...conversationHandlers,
  ...simulatorHandlers,
  // Anything else under /api is a contract gap; fail loudly instead of hitting the dev server.
  http.all(`${API}/*`, () => fail("NOT_FOUND", "This endpoint is not available in the demo yet.")),
];
