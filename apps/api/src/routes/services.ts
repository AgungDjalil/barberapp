import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { serviceInputSchema } from "@barberbot/shared";
import type { Service, ServiceInput } from "@barberbot/shared";
import { requireAdmin, requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { bookings, services } from "../db/schema.js";
import { newId } from "../db/ids.js";

const partialServiceInputSchema = serviceInputSchema.partial();

export default async function servicesRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get("/", { preHandler: requireAuth }, async (_request, reply) => {
    const rows = app.db
      .select()
      .from(services)
      .orderBy(asc(services.name))
      .all();

    void reply.code(200);
    return rows;
  });

  app.post(
    "/",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<Service> => {
      const parse = serviceInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const input: ServiceInput = parse.data;
      const id = newId("svc");

      await app.db.insert(services).values({
        id,
        name: input.name,
        durationMinutes: input.durationMinutes,
        priceIdr: input.priceIdr,
        active: input.active,
      });

      const row = app.db
        .select()
        .from(services)
        .where(eq(services.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "Service not found after create");
      }

      void reply.code(201);
      return row;
    },
  );

  app.patch(
    "/:id",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<Service> => {
      const parse = partialServiceInputSchema.safeParse(request.body);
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
        .from(services)
        .where(eq(services.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "Service not found");
      }

      const input: Partial<ServiceInput> = parse.data;
      if (Object.keys(input).length > 0) {
        await app.db
          .update(services)
          .set({
            ...(input.name !== undefined && { name: input.name }),
            ...(input.durationMinutes !== undefined && {
              durationMinutes: input.durationMinutes,
            }),
            ...(input.priceIdr !== undefined && { priceIdr: input.priceIdr }),
            ...(input.active !== undefined && { active: input.active }),
          })
          .where(eq(services.id, id));
      }

      const row = app.db
        .select()
        .from(services)
        .where(eq(services.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "Service not found after update");
      }

      void reply.code(200);
      return row;
    },
  );

  app.delete(
    "/:id",
    { preHandler: [requireAuth, requireAdmin] },
    async (request, reply): Promise<void> => {
      const { id } = request.params as { id: string };

      const existing = app.db
        .select()
        .from(services)
        .where(eq(services.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "Service not found");
      }

      const inUse = app.db
        .select({ id: bookings.id })
        .from(bookings)
        .where(eq(bookings.serviceId, id))
        .get();

      if (inUse !== undefined) {
        throw new ApiError(
          "CONFLICT",
          "This service is still used by bookings. Turn it off instead.",
        );
      }

      await app.db.delete(services).where(eq(services.id, id));

      void reply.code(204);
    },
  );
}
