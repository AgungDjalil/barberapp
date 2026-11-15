import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { loginSchema } from "@barberbot/shared";
import type { LoginResponse, Role, User } from "@barberbot/shared";
import { verifyPassword } from "../auth/password.js";
import { issueToken, revokeToken } from "../auth/tokens.js";
import { requireAuth } from "../auth/guard.js";
import { ApiError, zodFieldErrors } from "../errors.js";
import { users } from "../db/schema.js";
import { loadConfig } from "../config.js";

const TOKEN_TTL_DAYS = loadConfig().tokenTtlDays;

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/login", async (request, reply): Promise<LoginResponse> => {
    const parse = loginSchema.safeParse(request.body);
    if (!parse.success) {
      throw new ApiError(
        "VALIDATION",
        "Validation failed",
        zodFieldErrors(parse.error),
      );
    }

    const { email, password } = parse.data;

    const user = app.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .get();

    if (user === undefined) {
      throw new ApiError("UNAUTHORIZED", "Wrong email or password");
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      throw new ApiError("UNAUTHORIZED", "Wrong email or password");
    }

    const token = await issueToken(app.db, user.id, TOKEN_TTL_DAYS);
    const publicUser: User = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as Role,
    };

    void reply.code(200);
    return { token, user: publicUser };
  });

  app.get("/me", { preHandler: requireAuth }, async (_request, reply) => {
    void reply.code(200);
    return _request.user;
  });

  app.post("/logout", { preHandler: requireAuth }, async (request, reply) => {
    const header = request.headers.authorization;
    const token =
      header !== undefined && header.startsWith("Bearer ")
        ? header.slice("Bearer ".length)
        : "";

    await revokeToken(app.db, token);
    void reply.code(204);
    return;
  });
}
