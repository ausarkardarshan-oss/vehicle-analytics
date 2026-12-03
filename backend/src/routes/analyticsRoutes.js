import { Router } from "express";
import { validateAnalyticsQuery, validatePaginationQuery } from "../middleware/validate.js";

export function createAnalyticsRoutes(controller) {
  const router = Router();

  router.get("/health", controller.health);
  router.get("/analytics/summary", validateAnalyticsQuery, controller.summary);
  router.get("/analytics/total", validateAnalyticsQuery, controller.total);
  router.get("/analytics/by-type", validateAnalyticsQuery, controller.byType);
  router.get("/analytics/by-color", validateAnalyticsQuery, controller.byColor);
  router.get("/analytics/directions", validateAnalyticsQuery, controller.directions);
  router.get("/analytics/daily", validateAnalyticsQuery, controller.daily);
  router.get("/analytics/hourly", validateAnalyticsQuery, controller.hourly);
  router.get("/events", validateAnalyticsQuery, validatePaginationQuery, controller.recentEvents);
  router.get("/events/export", validateAnalyticsQuery, controller.exportCsv);
  router.get("/sessions", validatePaginationQuery, controller.sessions);
  router.get("/stream/status", controller.streamStatus);

  return router;
}
