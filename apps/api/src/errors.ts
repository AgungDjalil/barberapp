import type { ApiErrorCode } from "@barberbot/shared";
import type { ZodError } from "zod";

export class ApiError extends Error {
  code: ApiErrorCode;
  fieldErrors?: Record<string, string>;

  constructor(
    code: ApiErrorCode,
    message: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export const HTTP_STATUS: Record<ApiErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_STATE: 409,
  OUTSIDE_HOURS: 422,
  IN_PAST: 422,
  WINDOW_EXPIRED: 422,
};

export function zodFieldErrors(zerr: ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of zerr.issues) {
    fieldErrors[issue.path.join(".")] = issue.message;
  }
  return fieldErrors;
}
