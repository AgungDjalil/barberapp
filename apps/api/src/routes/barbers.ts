import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { barberInputSchema, WEEKDAYS } from "@barberbot/shared";
import type { Barber, BarberInput, DayHours, Weekday } from "@barberbot/shared";
import { requireAdmin, requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { barberHours, barbers, bookings } from "../db/schema.js";
import { newId } from "../db/ids.js";

const partialBarberInputSchema = barberInputSchema.partial();

const DEFAULT_CLOSED_START = "09:00";
const DEFAULT_CLOSED_END = "17:00";

function mapDayHours(row: {
  weekday: number;
  open: boolean;
  start: string | null;
  end: string | null;
}): DayHours {
  return {
    weekday: row.weekday as Weekday,
    open: row.open,
    start: row.start ?? DEFAULT_CLOSED_START,
    end: row.end ?? DEFAULT_CLOSED_END,
  };
}

function ensureWeeklyHours(rows: DayHours[]): DayHours[] {
  const byWeekday = new Map(rows.map((r) => [r.weekday, r]));
  return WEEKDAYS.map(
    (weekday) =>
      byWeekday.get(weekday) ?? {
        weekday,
        open: false,
        start: DEFAULT_CLOSED_START,
        end: DEFAULT_CLOSED_END,
      },
  );
}

function loadHoursByBarberId(
  db: FastifyInstance["db"],
  barberId: string,
): DayHours[] {
  const rows = db
    .select()
    .from(barberHours)
    .where(eq(barberHours.barberId, barberId))
    .orderBy(asc(barberHours.weekday))
    .all();
  return ensureWeeklyHours(rows.map(mapDayHours));
}

export default async function barbersRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get("/", { preHandler: requireAuth }, async (_request, reply) => {
    const rows = app.db
      .select()
      .from(barbers)
      .orderBy(asc(barbers.name))
      .all();

    const hoursRows = app.db
      .select()
      .from(barberHours)
      .orderBy(asc(barberHours.weekday))
      .all();
    const hoursMap = new Map<string, DayHours[]>();
    for (const row of hoursRows) {
      const list = hoursMap.get(row.barberId) ?? [];
      list.push(mapDayHours(row));
      hoursMap.set(row.barberId, list);
    }
    for (const [barberId, hours] of hoursMap) {
      hoursMap.set(barberId, ensureWeeklyHours(hours));
    }

    void reply.code(200);
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      hours: ensureWeeklyHours(hoursMap.get(row.id) ?? []),
    }));
  });

  app.post(
    "/",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<Barber> => {
      const parse = barberInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const input: BarberInput = parse.data;
      const id = newId("brb");

      app.db.transaction((tx) => {
        tx.insert(barbers).values({ id, name: input.name }).run();
        tx.insert(barberHours)
          .values(
            input.hours.map((day) => ({
              barberId: id,
              weekday: day.weekday,
              open: day.open,
              start: day.start,
              end: day.end,
            })),
          )
          .run();
      });

      const row = app.db
        .select()
        .from(barbers)
        .where(eq(barbers.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "Barber not found after create");
      }

      void reply.code(201);
      return { id: row.id, name: row.name, hours: loadHoursByBarberId(app.db, id) };
    },
  );

  app.patch(
    "/:id",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<Barber> => {
      const parse = partialBarberInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const { id } = request.params as { id: string };
      const existing = app.db
        .select()
        .from(barbers)
        .where(eq(barbers.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "Barber not found");
      }

      const input: Partial<BarberInput> = parse.data;
      const hours = input.hours;
      if (input.name !== undefined || hours !== undefined) {
        app.db.transaction((tx) => {
          if (input.name !== undefined) {
            tx.update(barbers)
              .set({ name: input.name })
              .where(eq(barbers.id, id))
              .run();
          }
          if (hours !== undefined) {
            tx.delete(barberHours).where(eq(barberHours.barberId, id)).run();
            tx.insert(barberHours)
              .values(
                hours.map((day) => ({
                  barberId: id,
                  weekday: day.weekday,
                  open: day.open,
                  start: day.start,
                  end: day.end,
                })),
              )
              .run();
          }
        });
      }

      const row = app.db
        .select()
        .from(barbers)
        .where(eq(barbers.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "Barber not found after update");
      }

      void reply.code(200);
      return { id: row.id, name: row.name, hours: loadHoursByBarberId(app.db, id) };
    },
  );

  app.delete(
    "/:id",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<void> => {
      const { id } = request.params as { id: string };

      const existing = app.db
        .select()
        .from(barbers)
        .where(eq(barbers.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "Barber not found");
      }

      const upcoming = app.db
        .select({ id: bookings.id })
        .from(bookings)
        .where(
          and(
            eq(bookings.barberId, id),
            gt(bookings.endAt, new Date().toISOString()),
            inArray(bookings.status, ["pending", "confirmed"]),
          ),
        )
        .get();

      if (upcoming !== undefined) {
        throw new ApiError(
          "CONFLICT",
          "This barber still has upcoming bookings.",
        );
      }

      await app.db.delete(barbers).where(eq(barbers.id, id));

      void reply.code(204);
    },
  );
}
