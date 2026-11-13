/** Special closed days: whole shop or one barber. Managed by admins. */
import { closureInputSchema, type Closure } from "@barberbot/shared";
import { http } from "msw/http";
import { API, authenticate, fail, json, latency, noContent, param, readBody, requireAdmin } from "../http";
import { getDb, mutate, newId } from "../store";

export const closureHandlers = [
  http.get(`${API}/closures`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    if (!auth.ok) return auth.response;
    return json([...getDb().closures].sort((a, b) => a.fromDate.localeCompare(b.fromDate)));
  }),

  http.post(`${API}/closures`, async ({ request }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const body = await readBody(request, closureInputSchema);
    if (!body.ok) return body.response;
    const closure: Closure = {
      id: newId("cls"),
      fromDate: body.data.fromDate,
      toDate: body.data.toDate,
      ...(body.data.barberId ? { barberId: body.data.barberId } : {}),
      ...(body.data.reason ? { reason: body.data.reason } : {}),
      createdAt: new Date().toISOString(),
    };
    mutate((db) => db.closures.push(closure));
    return json(closure, 201);
  }),

  http.delete(`${API}/closures/:id`, async ({ request, params }) => {
    await latency();
    const auth = requireAdmin(request);
    if (!auth.ok) return auth.response;
    const id = param(params.id);
    if (!getDb().closures.some((c) => c.id === id)) return fail("NOT_FOUND", "This closure no longer exists.");
    mutate((state) => {
      state.closures = state.closures.filter((c) => c.id !== id);
    });
    return noContent();
  }),
];
