import { loginSchema, type LoginResponse } from "@barberbot/shared";
import { http } from "msw/http";
import { API, authenticate, fail, json, latency, noContent, readBody, tokenFor } from "../http";
import { getDb } from "../store";

export const authHandlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    await latency();
    const body = await readBody(request, loginSchema);
    if (!body.ok) return body.response;
    const email = body.data.email.trim().toLowerCase();
    const found = getDb().users.find((u) => u.email === email && u.password === body.data.password);
    if (!found) return fail("UNAUTHORIZED", "Wrong email or password.");
    const { password: _password, ...user } = found;
    const response: LoginResponse = { token: tokenFor(user.id), user };
    return json(response);
  }),

  http.get(`${API}/auth/me`, async ({ request }) => {
    await latency();
    const auth = authenticate(request);
    return auth.ok ? json(auth.user) : auth.response;
  }),

  http.post(`${API}/auth/logout`, async () => {
    await latency();
    return noContent();
  }),
];
