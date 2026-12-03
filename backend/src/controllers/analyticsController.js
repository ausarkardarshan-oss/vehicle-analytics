export function createAnalyticsController({ analyticsService, streamService, dbHealthCheck }) {
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  return {
    health: wrap(async (_req, res) => {
      try {
        await dbHealthCheck();
        return res.status(200).json({
          status: "ok",
          database: "connected",
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        return res.status(503).json({
          status: "degraded",
          database: "disconnected",
          error: err.message,
          timestamp: new Date().toISOString(),
        });
      }
    }),

    summary: wrap(async (req, res) => {
      const data = await analyticsService.getSummary(req.validatedFilters);
      res.json(data);
    }),

    total: wrap(async (req, res) => {
      const data = await analyticsService.getTotalCount(req.validatedFilters);
      res.json(data);
    }),

    byType: wrap(async (req, res) => {
      const items = await analyticsService.getCountsByType(req.validatedFilters);
      res.json({ items });
    }),

    byColor: wrap(async (req, res) => {
      const items = await analyticsService.getCountsByColor(req.validatedFilters);
      res.json({ items });
    }),

    directions: wrap(async (req, res) => {
      const data = await analyticsService.getDirectionCounts(req.validatedFilters);
      res.json(data);
    }),

    daily: wrap(async (req, res) => {
      const items = await analyticsService.getDailyAnalytics(req.validatedFilters);
      res.json({ items });
    }),

    hourly: wrap(async (req, res) => {
      const items = await analyticsService.getHourlyAnalytics(req.validatedFilters);
      res.json({ items });
    }),

    recentEvents: wrap(async (req, res) => {
      const data = await analyticsService.getRecentEvents({
        ...req.validatedFilters,
        ...req.pagination,
      });
      res.json(data);
    }),

    exportCsv: wrap(async (req, res) => {
      const csv = await analyticsService.exportEventsCsv(req.validatedFilters);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="vehicle-events.csv"');
      res.status(200).send(csv);
    }),

    sessions: wrap(async (req, res) => {
      const data = await analyticsService.getSessions(req.pagination);
      res.json(data);
    }),

    streamStatus: wrap(async (_req, res) => {
      const status = await streamService.getStreamStatus();
      res.json(status);
    }),
  };
}
