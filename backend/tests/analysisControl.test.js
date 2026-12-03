import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createApp } from "../src/app.js";

describe("Analysis Lifecycle API (Phase 4)", () => {
  const mockSession = {
    sessionId: "vid-abc123456789",
    videoId: "9f4e632f-5903-4661-8165-b0f5e5a1c1b7",
    status: "Processing",
    processedFrames: 12,
    totalFrames: 100,
    progressPct: 12,
  };

  const app = createApp({
    analyticsService: {},
    streamService: { getStreamStatus: async () => ({}) },
    dbHealthCheck: async () => true,
    videoService: {
      uploadDir: ".",
      async getVideoPath(id) {
        if (id === mockSession.videoId) {
          return { filePath: `/uploads/${id}.mp4`, record: { originalName: "sample.mp4" } };
        }
        return null;
      },
    },
    analysisService: {
      isValidSessionId: () => true,
      async getWorkerHealth() {
        return { reachable: true, status: "ok", modelLoaded: true };
      },
      async getActiveSession() {
        return { workerReachable: true, session: mockSession };
      },
      async startSession() {
        return mockSession;
      },
      async controlSession(_id, action) {
        return {
          ...mockSession,
          status: action === "pause" ? "Paused" : action === "resume" ? "Processing" : "Stopped",
        };
      },
      async getSessionStatus() {
        return mockSession;
      },
    },
  });

  it("handles start, pause, resume, stop, and missing videoId validation", async () => {
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      const badStart = await fetch(`${base}/api/analysis/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(badStart.status, 400);

      const startRes = await fetch(`${base}/api/analysis/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoId: mockSession.videoId }),
      });
      assert.equal(startRes.status, 201);
      const started = await startRes.json();
      assert.equal(started.session.status, "Processing");

      const pauseRes = await fetch(`${base}/api/analysis/${mockSession.sessionId}/pause`, {
        method: "POST",
      });
      assert.equal(pauseRes.status, 200);
      assert.equal((await pauseRes.json()).session.status, "Paused");

      const resumeRes = await fetch(`${base}/api/analysis/${mockSession.sessionId}/resume`, {
        method: "POST",
      });
      assert.equal(resumeRes.status, 200);
      assert.equal((await resumeRes.json()).session.status, "Processing");

      const stopRes = await fetch(`${base}/api/analysis/${mockSession.sessionId}/stop`, {
        method: "POST",
      });
      assert.equal(stopRes.status, 200);
      assert.equal((await stopRes.json()).session.status, "Stopped");

      const badSnap = await fetch(`${base}/api/snapshots/..%2Fsecret.txt`);
      assert.equal(badSnap.status, 400);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
