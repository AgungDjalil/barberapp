import type {
  Barber,
  Booking,
  Closure,
  Conversation,
  Customer,
  FaqEntry,
  ISODate,
  Message,
  Service,
  User,
  WeeklyHours,
} from "@barberbot/shared";
import type { AgentState } from "./agent";

export interface MockUser extends User {
  password: string;
}

/** The whole mock backend state. Persisted to localStorage as JSON. */
export interface MockDb {
  version: 2;
  /** Monday (shop date) of the week the seed was built for. */
  seededForWeek: ISODate;
  users: MockUser[];
  services: Service[];
  barbers: Barber[];
  faq: FaqEntry[];
  openingHours: WeeklyHours;
  customers: Customer[];
  bookings: Booking[];
  /** Special closed days: whole shop or one barber. */
  closures: Closure[];
  conversations: Conversation[];
  messages: Message[];
  /** Customer id the Simulator chats as. */
  simulatorCustomerId: string;
  /** Scripted agent memory per conversation (Simulator only). */
  agentStates?: Record<string, AgentState>;
}
