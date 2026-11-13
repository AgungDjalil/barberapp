/**
 * The typed API client. Every page goes through `api`; nothing else calls fetch.
 * Types come from @barberbot/shared, so the mock and the real backend share one
 * contract (docs/api-contract.md).
 */
import type {
  ApiErrorBody,
  ApiErrorCode,
  AvailabilityQuery,
  AvailabilityResponse,
  Barber,
  BarberInput,
  Booking,
  BookingInput,
  BookingQuery,
  BookingStatus,
  Closure,
  Conversation,
  ConversationListItem,
  ConversationQuery,
  Customer,
  CustomerInput,
  CustomerQuery,
  ClosureInput,
  FaqEntry,
  FaqInput,
  ID,
  LoginInput,
  LoginResponse,
  Message,
  OpeningHoursInput,
  RevenueQuery,
  RevenueStats,
  Service,
  ServiceInput,
  SimulatorSendResponse,
  SimulatorSession,
  StatsOverview,
  User,
  WeeklyHours,
} from "@barberbot/shared";
import { API_BASE_URL } from "./config";
import { getToken } from "./token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | "NETWORK";
  readonly fieldErrors: Record<string, string>;

  constructor(status: number, code: ApiErrorCode | "NETWORK", message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

type QueryValue = string | number | boolean | undefined | null;
type Query = Record<string, QueryValue>;

interface RequestOptions {
  query?: Query | undefined;
  body?: unknown;
}

let onUnauthorized: (() => void) | null = null;

/** Called on any 401, so the app can sign the user out. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return `${API_BASE_URL}${path}${qs ? `?${qs}` : ""}`;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    "message" in value &&
    typeof (value as { message: unknown }).message === "string"
  );
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Can't reach the server. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;

  let payload: unknown;
  try {
    payload = (await res.json()) as unknown;
  } catch {
    payload = null;
  }

  if (!res.ok) {
    if (res.status === 401) onUnauthorized?.();
    if (isApiErrorBody(payload)) {
      throw new ApiError(res.status, payload.code, payload.message, payload.fieldErrors);
    }
    throw new ApiError(res.status, "NETWORK", `Request failed (${res.status}).`);
  }
  return payload as T;
}

const get = <T>(path: string, query?: Query) => request<T>("GET", path, { query });
const post = <T>(path: string, body?: unknown) => request<T>("POST", path, { body: body ?? {} });
const patch = <T>(path: string, body: unknown) => request<T>("PATCH", path, { body });
const put = <T>(path: string, body: unknown) => request<T>("PUT", path, { body });
const del = (path: string) => request<undefined>("DELETE", path);

const enc = encodeURIComponent;

export const api = {
  auth: {
    login: (input: LoginInput) => post<LoginResponse>("/auth/login", input),
    me: () => get<User>("/auth/me"),
    logout: () => post<undefined>("/auth/logout"),
  },
  services: {
    list: () => get<Service[]>("/services"),
    create: (input: ServiceInput) => post<Service>("/services", input),
    update: (id: ID, input: Partial<ServiceInput>) => patch<Service>(`/services/${enc(id)}`, input),
    remove: (id: ID) => del(`/services/${enc(id)}`),
  },
  barbers: {
    list: () => get<Barber[]>("/barbers"),
    create: (input: BarberInput) => post<Barber>("/barbers", input),
    update: (id: ID, input: Partial<BarberInput>) => patch<Barber>(`/barbers/${enc(id)}`, input),
    remove: (id: ID) => del(`/barbers/${enc(id)}`),
  },
  faq: {
    list: () => get<FaqEntry[]>("/faq"),
    create: (input: FaqInput) => post<FaqEntry>("/faq", input),
    update: (id: ID, input: Partial<FaqInput>) => patch<FaqEntry>(`/faq/${enc(id)}`, input),
    remove: (id: ID) => del(`/faq/${enc(id)}`),
  },
  openingHours: {
    get: () => get<WeeklyHours>("/opening-hours"),
    update: (input: OpeningHoursInput) => put<WeeklyHours>("/opening-hours", input),
  },
  customers: {
    list: (query: CustomerQuery = {}) => get<Customer[]>("/customers", { ...query }),
    get: (id: ID) => get<Customer>(`/customers/${enc(id)}`),
    create: (input: CustomerInput) => post<Customer>("/customers", input),
  },
  bookings: {
    list: (query: BookingQuery = {}) => get<Booking[]>("/bookings", { ...query }),
    create: (input: BookingInput) => post<Booking>("/bookings", input),
    update: (id: ID, input: Partial<BookingInput>) => patch<Booking>(`/bookings/${enc(id)}`, input),
    setStatus: (id: ID, status: BookingStatus) => post<Booking>(`/bookings/${enc(id)}/status`, { status }),
  },
  closures: {
    list: () => get<Closure[]>("/closures"),
    create: (input: ClosureInput) => post<Closure>("/closures", input),
    remove: (id: ID) => del(`/closures/${enc(id)}`),
  },
  availability: {
    get: (query: AvailabilityQuery) => get<AvailabilityResponse>("/availability", { ...query }),
  },
  conversations: {
    list: (query: ConversationQuery = {}) => get<ConversationListItem[]>("/conversations", { ...query }),
    get: (id: ID) => get<ConversationListItem>(`/conversations/${enc(id)}`),
    takeOver: (id: ID) => post<Conversation>(`/conversations/${enc(id)}/takeover`),
    returnToBot: (id: ID) => post<Conversation>(`/conversations/${enc(id)}/return-to-bot`),
    messages: (id: ID) => get<Message[]>(`/conversations/${enc(id)}/messages`),
    reply: (id: ID, text: string) => post<Message>(`/conversations/${enc(id)}/messages`, { text }),
  },
  simulator: {
    session: () => get<SimulatorSession>("/simulator/session"),
    send: (text: string) => post<SimulatorSendResponse>("/simulator/messages", { text }),
  },
  stats: {
    overview: () => get<StatsOverview>("/stats/overview"),
    revenue: (query: RevenueQuery) => get<RevenueStats>("/stats/revenue", { ...query }),
  },
} as const;

export type Api = typeof api;
