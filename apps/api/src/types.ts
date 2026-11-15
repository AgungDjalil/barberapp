import "fastify";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { User } from "@barberbot/shared";
import type * as schema from "./db/schema.js";

declare module "fastify" {
  interface FastifyInstance {
    db: BetterSQLite3Database<typeof schema>;
  }

  interface FastifyRequest {
    user: User;
  }
}
