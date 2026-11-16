import type { ApiErrorCode } from "@barberbot/shared";
import fastify from "fastify";
import type { FastifyInstance } from "fastify";
import { ApiError, HTTP_STATUS } from "./errors.js";
import healthRoutes from "./routes/health.js";
import { loadConfig } from "./config.js";
import { createDb } from "./db/db.js";
import { seed } from "./db/seed.js";
import authRoutes from "./routes/auth.js";
import servicesRoutes from "./routes/services.js";
import barbersRoutes from "./routes/barbers.js";
import faqRoutes from "./routes/faq.js";
import openingHoursRoutes from "./routes/opening-hours.js";
import closuresRoutes from "./routes/closures.js";
import "./types.js";

export interface BuildAppOptions {
  dbPath?: string;
  bodyLimit?: number;
}

export async function buildApp(
  opts: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = fastify({
    logger: process.env.NODE_ENV !== "test",
    bodyLimit: opts.bodyLimit,
  });

  app.removeAllContentTypeParsers();
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    app.getDefaultJsonParser("error", "error"),
  );

  const dbPath = opts.dbPath ?? loadConfig().dbPath;
  const { db, sqlite } = createDb(dbPath);
  app.decorate("db", db);
  app.addHook("onClose", async () => {
    sqlite.close();
  });
  await seed(db);

  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send({ code: "NOT_FOUND", message: "Route not found" });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      const body: { code: ApiErrorCode; message: string; fieldErrors?: Record<string, string> } = {
        code: error.code,
        message: error.message,
      };
      if (error.fieldErrors !== undefined) {
        body.fieldErrors = error.fieldErrors;
      }
      void reply.code(HTTP_STATUS[error.code]).send(body);
      return;
    }

    if (typeof error === "object" && error !== null) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      const code = (error as { code?: string }).code;

      if (
        statusCode === 400 &&
        typeof code === "string" &&
        code.startsWith("FST_ERR_CTP")
      ) {
        void reply
          .code(400)
          .send({
            code: "VALIDATION",
            message: "The request body is not valid JSON",
          });
        return;
      }

      if (statusCode === 413) {
        void reply
          .code(400)
          .send({
            code: "VALIDATION",
            message: "The request body is too large",
          });
        return;
      }

      if (statusCode === 415) {
        void reply
          .code(400)
          .send({ code: "VALIDATION", message: "Use application/json" });
        return;
      }
    }

    app.log.error({ method: request.method, url: request.url, error });
    void reply.code(500).send({ message: "Internal server error" });
  });

  await app.register(healthRoutes, { prefix: "/api/health" });
  await app.register(authRoutes, { prefix: "/api/auth" });
  await app.register(servicesRoutes, { prefix: "/api/services" });
  await app.register(barbersRoutes, { prefix: "/api/barbers" });
  await app.register(faqRoutes, { prefix: "/api/faq" });
  await app.register(openingHoursRoutes, { prefix: "/api/opening-hours" });
  await app.register(closuresRoutes, { prefix: "/api/closures" });

  return app;
}
