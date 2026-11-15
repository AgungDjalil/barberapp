import { loadConfig } from "./config.js";
import { buildApp } from "./server.js";

const config = loadConfig();
const app = await buildApp({ dbPath: config.dbPath });

await app.listen({ port: config.port, host: "0.0.0.0" });

app.log.info(`BarberBot API listening on http://localhost:${config.port}`);
