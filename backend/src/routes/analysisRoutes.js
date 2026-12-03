import { Router } from "express";

export function createAnalysisRoutes(controller) {
  const router = Router();

  router.get("/analysis/worker-health", controller.workerHealth);
  router.get("/analysis/active", controller.active);
  router.post("/analysis/start", controller.start);
  router.post("/analysis/:sessionId/pause", controller.pause);
  router.post("/analysis/:sessionId/resume", controller.resume);
  router.post("/analysis/:sessionId/stop", controller.stop);
  router.get("/analysis/:sessionId/status", controller.status);
  router.get("/analysis/:sessionId/stream", controller.stream);
  router.get("/analysis/:sessionId/frame", controller.frame);
  router.get("/snapshots/:filename", controller.snapshot);

  return router;
}
