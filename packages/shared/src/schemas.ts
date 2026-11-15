/**
 * Zod schemas for every request body. The web forms and the mock API validate
 * with the same schemas, and the backend can reuse them later.
 */
import { z } from "zod";
import {
  BOOKING_STATUSES,
  CONVERSATION_STATUSES,
  SLOT_STEP_MINUTES,
  WEEKDAYS,
} from "./domain.js";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const hhmmSchema = z.string().regex(HHMM, "Use 24-hour time, e.g. 09:30");

export const idSchema = z.string().min(1, "Required");

const toMinutes = (hhmm: string): number => {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
};

export const dayHoursSchema = z
  .object({
    weekday: z.literal(WEEKDAYS),
    open: z.boolean(),
    start: hhmmSchema,
    end: hhmmSchema,
  })
  .refine((d) => !d.open || toMinutes(d.start) < toMinutes(d.end), {
    message: "Closing time must be after opening time",
    path: ["end"],
  });

export const weeklyHoursSchema = z
  .array(dayHoursSchema)
  .length(7, "Give hours for all 7 weekdays")
  .refine((days) => days.every((d, i) => d.weekday === i), {
    message: "Weekdays must be listed Monday to Sunday",
  });

export const loginSchema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Enter your password"),
});

export const serviceInputSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "At most 60 characters"),
  durationMinutes: z
    .number({ error: "Enter a duration" })
    .int("Whole minutes only")
    .min(SLOT_STEP_MINUTES, `At least ${SLOT_STEP_MINUTES} minutes`)
    .max(240, "At most 240 minutes")
    .multipleOf(SLOT_STEP_MINUTES, `Use steps of ${SLOT_STEP_MINUTES} minutes`),
  priceIdr: z
    .number({ error: "Enter a price" })
    .int("Whole rupiah only")
    .min(0, "Price cannot be negative")
    .max(10_000_000, "At most Rp10.000.000"),
  active: z.boolean(),
});

export const barberInputSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "At most 60 characters"),
  hours: weeklyHoursSchema.refine((days) => days.some((d) => d.open), {
    message: "A barber needs at least one working day",
  }),
});

export const faqInputSchema = z.object({
  question: z.string().trim().min(5, "At least 5 characters").max(200, "At most 200 characters"),
  answer: z.string().trim().min(5, "At least 5 characters").max(1000, "At most 1000 characters"),
  keywords: z
    .array(z.string().trim().min(2, "Keywords need at least 2 characters").max(30))
    .min(1, "Add at least one keyword")
    .max(15, "At most 15 keywords"),
});

export const customerInputSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "At most 60 characters"),
  phone: z.string().trim().regex(/^\+\d{8,15}$/, "Use E.164 form, e.g. +6281234567890").optional(),
});

export const openingHoursInputSchema = weeklyHoursSchema;

export const bookingInputSchema = z.object({
  customerId: idSchema,
  serviceId: idSchema,
  barberId: idSchema,
  startAt: z.iso.datetime({ offset: true, error: "Pick a start time" }),
});

export const bookingStatusInputSchema = z.object({
  status: z.enum(BOOKING_STATUSES),
});

export const staffReplyInputSchema = z.object({
  text: z.string().trim().min(1, "Write a message").max(1000, "At most 1000 characters"),
});

export const simulatorMessageInputSchema = z.object({
  text: z.string().trim().min(1, "Write a message").max(1000, "At most 1000 characters"),
});

export const closureInputSchema = z
  .object({
    fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a start date"),
    toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick an end date"),
    barberId: idSchema.optional(),
    reason: z.string().trim().max(120, "At most 120 characters").optional(),
  })
  .refine((c) => c.toDate >= c.fromDate, {
    message: "The end date must be on or after the start date",
    path: ["toDate"],
  });

export const conversationStatusSchema = z.enum(CONVERSATION_STATUSES);

export type LoginInput = z.infer<typeof loginSchema>;
export type ServiceInput = z.infer<typeof serviceInputSchema>;
export type BarberInput = z.infer<typeof barberInputSchema>;
export type FaqInput = z.infer<typeof faqInputSchema>;
export type CustomerInput = z.infer<typeof customerInputSchema>;
export type OpeningHoursInput = z.infer<typeof openingHoursInputSchema>;
export type BookingInput = z.infer<typeof bookingInputSchema>;
export type BookingStatusInput = z.infer<typeof bookingStatusInputSchema>;
export type StaffReplyInput = z.infer<typeof staffReplyInputSchema>;
export type SimulatorMessageInput = z.infer<typeof simulatorMessageInputSchema>;
export type ClosureInput = z.infer<typeof closureInputSchema>;
