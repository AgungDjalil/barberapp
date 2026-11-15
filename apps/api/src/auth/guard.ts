import type { FastifyReply, FastifyRequest } from "fastify";
import { ApiError } from "../errors.js";
import { resolveUser } from "./tokens.js";

async function authenticate(request: FastifyRequest): Promise<void> {
  const header = request.headers.authorization;
  const token =
    header !== undefined && header.startsWith("Bearer ")
      ? header.slice("Bearer ".length)
      : undefined;

  const user = await resolveUser(request.server.db, token);
  if (user === null) {
    throw new ApiError("UNAUTHORIZED", "Sign in to continue");
  }

  request.user = user;
}

export async function requireAuth(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  await authenticate(request);
}

export async function requireAdmin(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  await authenticate(request);

  if (request.user.role !== "admin") {
    throw new ApiError("FORBIDDEN", "Only admins can do that");
  }
}
