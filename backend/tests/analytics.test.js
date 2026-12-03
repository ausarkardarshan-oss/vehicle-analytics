import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApp } from "../src/app.js";

function createMockAnalyticsService() {
  return {
    async getTotalCount() {
      return { total: 4 };
    },
    async getCountsByType() {
      return [
        { type: "Car", count: 3 },
        { type: "Motorcycle", count: 0 },
        { type: "Bus", count: 1 },
        { type: "Truck", count: 0 },
        { type: "Other", count: 0 },
      ];
    },
    async getCountsByColor() {
      return [{ color: "White", count: 3 }, { color: "Red", count: 1 }];
    },
    async getDirectionCounts() {
      return {
        incoming: 2,
        outgoing: 2,
        breakdown: [
          { direction: "Incoming", count: 2 },
          { direction: "Outgoing", count: 2 },
        ],
      };
    },
    async getSummary(filters) {
      return {
        filters,
        totalVehicles: 4,
        byType: await this.getCountsByType(),
        byColor: await this.getCountsByColor(),
        directions: await this.getDirectionCounts(),
      };
    },
    async getDailyAnalytics() {
      return [{ date: "2026-12-03", total: 4, incoming: 2, outgoing: 2 }];
    },
    async getHourlyAnalytics() {
      return [{ hour: "2026-12-03 10:00", total: 4, incoming: 2, outgoing: 2 }];
    },
    async getRecentEvents({ page, limit }) {
      return {
        events: [{ id: 1, tracking_id: 1, vehicle_type: "Car", vehicle_color: "White" }],
        pagination: { page, limit, total: 1, totalPages: 1 },
      };
    },
    async exportEventsCsv() {
      return '"id","tracking_id","vehicle_type"\r\n"1","1","Car"';
    },
    async getSessions({ page, limit }) {
      return {
        sessions: [{ session_id: "sess-1", total_vehicles: 4, cars: 3, two_wheelers: 0 }],
        pagination: { page, limit, total: 1, totalPages: 1 },
      };
    },
  };
}

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

describe("Vehicle Analytics Backend API", () => {
  const app = createApp({
    analyticsService: createMockAnalyticsService(),
    streamService: {
      async getStreamStatus() {
        return { path: "traffic", serverReachable: true, online: true, ready: true };
      },
    },
    dbHealthCheck: async () => true,
  });

  it("returns 200 on /api/health", async () => {
    await withServer(app, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.status, "ok");
      assert.equal(body.database, "connected");
    });
  });

  it("returns summary and stream status", async () => {
    await withServer(app, async (baseUrl) => {
      const summaryRes = await fetch(`${baseUrl}/api/analytics/summary`);
      assert.equal(summaryRes.status, 200);
      const summary = await summaryRes.json();
      assert.equal(summary.totalVehicles, 4);
      assert.equal(summary.directions.incoming, 2);

      const streamRes = await fetch(`${baseUrl}/api/stream/status`);
      assert.equal(streamRes.status, 200);
      const stream = await streamRes.json();
      assert.equal(stream.ready, true);

      const hourlyRes = await fetch(`${baseUrl}/api/analytics/hourly`);
      assert.equal(hourlyRes.status, 200);
      const hourly = await hourlyRes.json();
      assert.equal(hourly.items[0].total, 4);
    });
  });

  it("validates query filters and pagination", async () => {
    await withServer(app, async (baseUrl) => {
      const badDate = await fetch(`${baseUrl}/api/analytics/summary?startDate=not-a-date`);
      assert.equal(badDate.status, 400);

      const badLimit = await fetch(`${baseUrl}/api/events?limit=500`);
      assert.equal(badLimit.status, 400);

      const badType = await fetch(`${baseUrl}/api/events?vehicleType=Spaceship`);
      assert.equal(badType.status, 400);

      const okEvents = await fetch(`${baseUrl}/api/events?page=1&limit=10&vehicleType=Car`);
      assert.equal(okEvents.status, 200);
      const body = await okEvents.json();
      assert.equal(body.pagination.limit, 10);

      const csvRes = await fetch(`${baseUrl}/api/events/export?vehicleType=Car`);
      assert.equal(csvRes.status, 200);
      assert.match(csvRes.headers.get("content-type") || "", /text\/csv/i);
      const csvText = await csvRes.text();
      assert.match(csvText, /tracking_id/);

      const sessRes = await fetch(`${baseUrl}/api/sessions?page=1&limit=10`);
      assert.equal(sessRes.status, 200);
      const sessJson = await sessRes.json();
      assert.equal(sessJson.sessions[0].session_id, "sess-1");
    });
  });
});
