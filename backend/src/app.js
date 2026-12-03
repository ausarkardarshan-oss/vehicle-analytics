import cors from "cors";
import express from "express";
import helmet from "helmet";

import { checkDatabaseHealth, pool } from "./config/db.js";
import { env } from "./config/env.js";
import { createAnalysisController } from "./controllers/analysisController.js";
import { createAnalyticsController } from "./controllers/analyticsController.js";
import { createVideoController } from "./controllers/videoController.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { createAnalysisRoutes } from "./routes/analysisRoutes.js";
import { createAnalyticsRoutes } from "./routes/analyticsRoutes.js";
import { createVideoRoutes } from "./routes/videoRoutes.js";
import { createAnalysisService } from "./services/analysisService.js";
import { createAnalyticsService } from "./services/analyticsService.js";
import { createStreamService } from "./services/streamService.js";
import { createVideoService } from "./services/videoService.js";

export function createApp(deps = {}) {
  const app = express();

  const allowedOrigins = String(env.corsOrigin)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      methods: ["GET", "POST", "DELETE"],
    })
  );
  app.use(express.json());

  const analyticsService = deps.analyticsService || createAnalyticsService(pool);
  const streamService = deps.streamService || createStreamService(env.mediamtx);
  const videoService = deps.videoService || createVideoService(env.uploadDir);
  const analysisService = deps.analysisService || createAnalysisService(env.aiWorkerUrl);
  const dbHealthCheck = deps.dbHealthCheck || checkDatabaseHealth;

  const controller = createAnalyticsController({
    analyticsService,
    streamService,
    dbHealthCheck,
  });
  const videoController = createVideoController(videoService);
  const analysisController = createAnalysisController({ analysisService, videoService });

  app.use("/api", createAnalyticsRoutes(controller));
  app.use("/api", createVideoRoutes(videoController, videoService, env.maxUploadMb));
  app.use("/api", createAnalysisRoutes(analysisController));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
