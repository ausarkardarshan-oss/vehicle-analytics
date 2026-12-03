import cors from "cors";
import express from "express";
import helmet from "helmet";

import { checkDatabaseHealth, pool } from "./config/db.js";
import { env } from "./config/env.js";
import { createAnalyticsController } from "./controllers/analyticsController.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createAnalyticsRoutes } from "./routes/analyticsRoutes.js";
import { createAnalyticsService } from "./services/analyticsService.js";
import { createStreamService } from "./services/streamService.js";

export function createApp(deps = {}) {
  const app = express();

  const allowedOrigins = String(env.corsOrigin)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      methods: ["GET"],
    })
  );
  app.use(express.json());

  const analyticsService = deps.analyticsService || createAnalyticsService(pool);
  const streamService = deps.streamService || createStreamService(env.mediamtx);
  const dbHealthCheck = deps.dbHealthCheck || checkDatabaseHealth;

  const controller = createAnalyticsController({
    analyticsService,
    streamService,
    dbHealthCheck,
  });

  app.use("/api", createAnalyticsRoutes(controller));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
