import { asc } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { openingHoursInputSchema, WEEKDAYS } from "@barberbot/shared";
import type { DayHours, OpeningHoursInput, Weekday, WeeklyHours } from "@barberbot/shared";
import { requireAdmin, requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { openingHours } from "../db/schema.js";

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

function ensureWeeklyHours(rows: DayHours[]): WeeklyHours {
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

export default async function openingHoursRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get("/", { preHandler: requireAuth }, async (_request, reply) => {
    const rows = app.db
      .select()
      .from(openingHours)
      .orderBy(asc(openingHours.weekday))
      .all();

    void reply.code(200);
    return ensureWeeklyHours(rows.map(mapDayHours));
  });

  app.put(
    "/",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<WeeklyHours> => {
      const parse = openingHoursInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const input: OpeningHoursInput = parse.data;

      app.db.transaction((tx) => {
        tx.delete(openingHours).run();
        tx.insert(openingHours)
          .values(
            input.map((day) => ({
              weekday: day.weekday,
              open: day.open,
              start: day.start,
              end: day.end,
            })),
          )
          .run();
      });

      const rows = app.db
        .select()
        .from(openingHours)
        .orderBy(asc(openingHours.weekday))
        .all();

      void reply.code(200);
      return ensureWeeklyHours(rows.map(mapDayHours));
    },
  );
}
