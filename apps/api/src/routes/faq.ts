import { asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { faqInputSchema } from "@barberbot/shared";
import type { FaqEntry, FaqInput } from "@barberbot/shared";
import { requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { faqEntries } from "../db/schema.js";
import { newId } from "../db/ids.js";

const partialFaqInputSchema = faqInputSchema.partial();

function parseKeywords(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function toFaqEntry(row: {
  id: string;
  question: string;
  answer: string;
  keywords: string;
}): FaqEntry {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    keywords: parseKeywords(row.keywords),
  };
}

export default async function faqRoutes(
  app: FastifyInstance,
): Promise<void> {
  app.get("/", { preHandler: requireAuth }, async (_request, reply) => {
    const rows = app.db
      .select()
      .from(faqEntries)
      .orderBy(asc(faqEntries.question))
      .all();

    void reply.code(200);
    return rows.map(toFaqEntry);
  });

  app.post(
    "/",
    { preHandler: requireAuth },
    async (request, reply): Promise<FaqEntry> => {
      const parse = faqInputSchema.safeParse(request.body);
      if (!parse.success) {
        throw new ApiError(
          "VALIDATION",
          "Validation failed",
          zodFieldErrors(parse.error),
        );
      }

      const input: FaqInput = parse.data;
      const id = newId("faq");

      await app.db.insert(faqEntries).values({
        id,
        question: input.question,
        answer: input.answer,
        keywords: JSON.stringify(input.keywords),
      });

      const row = app.db
        .select()
        .from(faqEntries)
        .where(eq(faqEntries.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "FAQ entry not found after create");
      }

      void reply.code(201);
      return toFaqEntry(row);
    },
  );

  app.patch(
    "/:id",
    { preHandler: requireAuth },
    async (request, reply): Promise<FaqEntry> => {
      const parse = partialFaqInputSchema.safeParse(request.body);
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
        .from(faqEntries)
        .where(eq(faqEntries.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "FAQ entry not found.");
      }

      const input: Partial<FaqInput> = parse.data;
      if (Object.keys(input).length > 0) {
        await app.db
          .update(faqEntries)
          .set({
            ...(input.question !== undefined && { question: input.question }),
            ...(input.answer !== undefined && { answer: input.answer }),
            ...(input.keywords !== undefined && {
              keywords: JSON.stringify(input.keywords),
            }),
          })
          .where(eq(faqEntries.id, id));
      }

      const row = app.db
        .select()
        .from(faqEntries)
        .where(eq(faqEntries.id, id))
        .get();

      if (row === undefined) {
        throw new ApiError("NOT_FOUND", "FAQ entry not found after update");
      }

      void reply.code(200);
      return toFaqEntry(row);
    },
  );

  app.delete(
    "/:id",
    { preHandler: requireAuth },
    async (request, reply): Promise<void> => {
      const { id } = request.params as { id: string };

      const existing = app.db
        .select()
        .from(faqEntries)
        .where(eq(faqEntries.id, id))
        .get();

      if (existing === undefined) {
        throw new ApiError("NOT_FOUND", "FAQ entry not found.");
      }

      await app.db.delete(faqEntries).where(eq(faqEntries.id, id));

      void reply.code(204);
    },
  );
}
