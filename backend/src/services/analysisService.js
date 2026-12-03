import { env } from "../config/env.js";

const SAFE_SESSION_REGEX = /^[a-z0-9-]{6,64}$/i;

export function createAnalysisService(workerUrl = env.aiWorkerUrl, fetchImpl = fetch) {
  const baseUrl = workerUrl.replace(/\/$/, "");

  async function requestWorker(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs || 5000);
    try {
      const res = await fetchImpl(`${baseUrl}${path}`, {
        method: options.method || "GET",
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      const isTimeout = err.name === "AbortError";
      const workerErr = new Error(
        isTimeout
          ? "AI Worker request timed out."
          : "AI Worker is not running. Start it with scripts/start-ai-worker.ps1."
      );
      workerErr.statusCode = 503;
      throw workerErr;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    baseUrl,

    isValidSessionId(sessionId) {
      return SAFE_SESSION_REGEX.test(String(sessionId || ""));
    },

    async getWorkerHealth() {
      try {
        const res = await requestWorker("/health", { timeoutMs: 2000 });
        return { reachable: res.ok, ...res.data };
      } catch {
        return { reachable: false, status: "offline", modelLoaded: false, activeSessionId: null };
      }
    },

    async getActiveSession() {
      try {
        const res = await requestWorker("/sessions/active", { timeoutMs: 2500 });
        return { workerReachable: res.ok, session: res.data?.session || null };
      } catch {
        return { workerReachable: false, session: null };
      }
    },

    async startSession({ sourceType = "upload", videoId = "", storedFilename = "", originalName = "", settings }) {
      const res = await requestWorker("/sessions/start", {
        method: "POST",
        body: { sourceType, videoId, storedFilename, originalName, settings },
        timeoutMs: 8000,
      });
      if (!res.ok) {
        const err = new Error(res.data?.error || "Failed to start analysis session.");
        err.statusCode = res.status;
        throw err;
      }
      return res.data.session;
    },

    async controlSession(sessionId, action) {
      if (!this.isValidSessionId(sessionId)) {
        const err = new Error("Invalid sessionId.");
        err.statusCode = 400;
        throw err;
      }
      const res = await requestWorker(`/sessions/${encodeURIComponent(sessionId)}/${action}`, {
        method: "POST",
        timeoutMs: 8000,
      });
      if (!res.ok) {
        const err = new Error(res.data?.error || `Failed to ${action} session.`);
        err.statusCode = res.status;
        throw err;
      }
      return res.data.session;
    },

    async getSessionStatus(sessionId) {
      if (!this.isValidSessionId(sessionId)) {
        const err = new Error("Invalid sessionId.");
        err.statusCode = 400;
        throw err;
      }
      const res = await requestWorker(`/sessions/${encodeURIComponent(sessionId)}/status`, {
        timeoutMs: 4000,
      });
      if (!res.ok) {
        const err = new Error(res.data?.error || "Session not found.");
        err.statusCode = res.status;
        throw err;
      }
      return res.data;
    },

    openStream(sessionId, signal) {
      return fetchImpl(`${baseUrl}/sessions/${encodeURIComponent(sessionId)}/stream.mjpg`, {
        signal,
      });
    },

    openFrame(sessionId, signal) {
      return fetchImpl(`${baseUrl}/sessions/${encodeURIComponent(sessionId)}/frame.jpg`, {
        signal,
      });
    },
  };
}
