import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { closureInputSchema } from "@barberbot/shared";
import type { Closure, ClosureInput } from "@barberbot/shared";
import { requireAdmin, requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { barbers, closures } from "../db/schema.js";
import { newId } from "../db/ids.js";

function toClosure(row: {
  id: string;
  fromDate: string;
  toDate: string;
  barberId: string | null;
  reason: string | null;
  createdAt: string;
}): Closure {
  return {
    id: row.id,
    fromDate: row.fromDate,
    toDate: row.toDate,
    ...(row.barberId !== null && { barberId: row.barberId }),
    ...(row.reason !== null && { reason: row.reason }),
    createdAt: row.createdAt,
  };
}

export default async function closuresRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get("/", { preHandler: requireAuth }, async (_request, reply) => {
    const rows = app.db
      .select()
      .from(closures)
      .orderBy(asc(closures.fromDate), asc(closures.id))
      .all();

    void reply.code(200);
    return rows.map(toClosure);
  });

  app.post(
    "/",
    { preHandler: requireAdmin },
    async (request, reply): Promise<Closure> => {
      const parse = closureInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const input: ClosureInput = parse.data;
      if (input.barberId !== undefined) {
        const barber = app.db
          .select({ id: barbers.id })
          .from(barbers)
          .where(eq(barbers.id, input.barberId))
          .get();
        if (barber === undefined) {
          throw new ApiError(
            "VALIDATION",
            `That barber doesn't exist: ${input.barberId}`,
          );
        }
      }

      const id = newId("cls");

      await app.db.insert(closures).values({
        id,
        fromDate: input.fromDate,
        toDate: input.toDate,
        ...(input.barberId !== undefined && { barberId: input.barberId }),
        ...(input.reason !== undefined && { reason: input.reason }),
        createdAt: new Date().toISOString(),
      });

      const row = app.db
        .select()
        .from(closures)
        .where(eq(closures.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "Closure not found after create");
      }

      void reply.code(201);
      return toClosure(row);
    },
  );

  app.delete(
    "/:id",
    { preHandler: requireAdmin },
    async (request, reply): Promise<void> => {
      const { id } = request.params as { id: string };

      const existing = app.db
        .select({ id: closures.id })
        .from(closures)
        .where(eq(closures.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "Closure not found.");
      }

      await app.db.delete(closures).where(eq(closures.id, id));

      void reply.code(204);
    },
  );
}
