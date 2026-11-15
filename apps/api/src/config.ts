export interface Config {
  port: number;
  dbPath: string;
  tokenTtlDays: number;
}

export function loadConfig(): Config {
  const rawPort = process.env.PORT;
  const port = rawPort === undefined ? 3000 : Number.parseInt(rawPort, 10);

  const rawTokenTtlDays = process.env.TOKEN_TTL_DAYS;
  const tokenTtlDays =
    rawTokenTtlDays === undefined
      ? 7
      : Number.parseInt(rawTokenTtlDays, 10);

  return {
    port: Number.isNaN(port) ? 3000 : port,
    dbPath: process.env.DB_PATH ?? "apps/api/data/barberbot.db",
    tokenTtlDays: Number.isNaN(tokenTtlDays) ? 7 : tokenTtlDays,
  };
}
