/** Demo accounts, shown on the login page and seeded into the mock API. */
export const DEMO_CREDENTIALS = [
  { role: "admin", email: "admin@barberbot.demo", password: "admin123" },
  { role: "staff", email: "staff@barberbot.demo", password: "staff123" },
] as const;
