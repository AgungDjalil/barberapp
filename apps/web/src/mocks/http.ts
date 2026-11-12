/** Small helpers shared by the mock handlers. */
import type { ApiErrorBody, ApiErrorCode, User } from "@barberbot/shared";
import { HttpResponse } from "msw/http";
import { delay } from "msw/utils/delay";
import type { z } from "zod";
import { getDb } from "./store";
import type { SlotError } from "./rules";

export const API = "/api";

export function json(data: unknown, status = 200): Response {
  return new HttpResponse(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export function noContent(): Response {
  return new HttpResponse(null, { status: 204 });
}

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_STATE: 409,
  OUTSIDE_HOURS: 422,
  IN_PAST: 422,
  WINDOW_EXPIRED: 422,
};

export function fail(code: ApiErrorCode, message: string, fieldErrors?: Record<string, string>): Response {
  const body: ApiErrorBody = fieldErrors ? { code, message, fieldErrors } : { code, message };
  return json(body, STATUS_BY_CODE[code]);
}

export function slotFail(error: SlotError): Response {
  return error.code === "VALIDATION" ? fail("VALIDATION", error.message, { startAt: error.message }) : fail(error.code, error.message);
}

/** A short, varied delay so loading states are visible in the demo. */
export function latency(): Promise<void> {
  return delay(150 + Math.floor(Math.random() * 300));
}

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response };

export async function readBody<S extends z.ZodType>(request: Request, schema: S): Promise<Parsed<z.infer<S>>> {
  let raw: unknown;
  try {
    raw = (await request.clone().json()) as unknown;
  } catch {
    return { ok: false, response: fail("VALIDATION", "The request body must be JSON.") };
  }
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    fieldErrors[key] ??= issue.message;
  }
  return { ok: false, response: fail("VALIDATION", "Some fields need attention.", fieldErrors) };
}

type Authed = { ok: true; user: User } | { ok: false; response: Response };

export function tokenFor(userId: string): string {
  return `mock.${userId}`;
}

export function authenticate(request: Request): Authed {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const found = getDb().users.find((u) => tokenFor(u.id) === token);
  if (!found) return { ok: false, response: fail("UNAUTHORIZED", "Your session has ended. Sign in again.") };
  const { password: _password, ...user } = found;
  return { ok: true, user };
}

export function requireAdmin(request: Request): Authed {
  const auth = authenticate(request);
  if (!auth.ok) return auth;
  if (auth.user.role !== "admin") {
    return { ok: false, response: fail("FORBIDDEN", "Only admins can change this.") };
  }
  return auth;
}

export function param(value: string | readonly string[] | undefined): string {
  return typeof value === "string" ? value : (value?.[0] ?? "");
}
