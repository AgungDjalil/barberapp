export interface Config {
  port: number;
  dbPath: string;
  tokenTtlDays: number;
}

export function loadConfig(): Config {
  const rawPort = process.env.PORT;
  const port = rawPort === undefined ? 3000 : Number.parseInt(rawPort, 10);

  return {
    port: Number.isNaN(port) ? 3000 : port,
    dbPath: process.env.DB_PATH ?? "apps/api/data/barberbot.db",
    tokenTtlDays: Number.parseInt(process.env.TOKEN_TTL_DAYS ?? "7", 10),
  };
}
