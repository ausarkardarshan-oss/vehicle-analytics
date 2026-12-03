import { pool } from "./config/db.js";
import { env } from "./config/env.js";
import { createApp } from "./app.js";

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`Vehicle Analytics Backend listening on http://localhost:${env.port}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; closing server and PostgreSQL pool...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
