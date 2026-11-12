import type { User } from "@barberbot/shared";

/**
 * Staff can do everything except manage barbers, services and opening hours.
 * The mock API enforces the same rule with 403 responses.
 */
export function canManageCatalog(user: User): boolean {
  return user.role === "admin";
}
