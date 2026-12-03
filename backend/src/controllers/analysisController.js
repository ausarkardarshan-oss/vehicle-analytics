import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { env } from "../config/env.js";

const SAFE_SNAPSHOT_REGEX = /^[a-z0-9_-]{4,96}\.jpg$/i;

export function createAnalysisController({ analysisService, videoService, snapshotDir = env.snapshotDir }) {
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  return {
    workerHealth: wrap(async (_req, res) => {
      const health = await analysisService.getWorkerHealth();
      res.json(health);
    }),

    active: wrap(async (_req, res) => {
      const data = await analysisService.getActiveSession();
      res.json(data);
    }),

    start: wrap(async (req, res) => {
      const { sourceType = "upload", videoId, settings } = req.body || {};
      if (sourceType === "sample" || sourceType === "rtsp") {
        const session = await analysisService.startSession({
          sourceType,
          videoId: sourceType,
          storedFilename: "",
          originalName: sourceType,
          settings,
        });
        return res.status(201).json({ session });
      }
      if (!videoId) {
        return res.status(400).json({ error: "videoId is required." });
      }
      const found = await videoService.getVideoPath(videoId);
      if (!found) {
        return res.status(404).json({ error: "Uploaded video not found." });
      }
      const session = await analysisService.startSession({
        sourceType: "upload",
        videoId,
        storedFilename: path.basename(found.filePath),
        originalName: found.record.originalName,
        settings,
      });
      return res.status(201).json({ session });
    }),

    pause: wrap(async (req, res) => {
      const session = await analysisService.controlSession(req.params.sessionId, "pause");
      res.json({ session });
    }),

    resume: wrap(async (req, res) => {
      const session = await analysisService.controlSession(req.params.sessionId, "resume");
      res.json({ session });
    }),

    stop: wrap(async (req, res) => {
      const session = await analysisService.controlSession(req.params.sessionId, "stop");
      res.json({ session });
    }),

    status: wrap(async (req, res) => {
      const session = await analysisService.getSessionStatus(req.params.sessionId);
      res.json({ session });
    }),

    stream: wrap(async (req, res) => {
      const { sessionId } = req.params;
      if (!analysisService.isValidSessionId(sessionId)) {
        return res.status(400).json({ error: "Invalid sessionId." });
      }
      const abortController = new AbortController();
      req.on("close", () => abortController.abort());

      const upstream = await analysisService.openStream(sessionId, abortController.signal);
      if (!upstream.ok || !upstream.body) {
        return res.status(upstream.status || 502).json({ error: "Stream unavailable." });
      }
      res.writeHead(200, {
        "Content-Type":
          upstream.headers.get("content-type") || "multipart/x-mixed-replace; boundary=frame",
        "Cache-Control": "no-store",
      });
      const nodeStream = Readable.fromWeb(upstream.body);
      nodeStream.on("error", () => res.end());
      nodeStream.pipe(res);
      return undefined;
    }),

    frame: wrap(async (req, res) => {
      const { sessionId } = req.params;
      if (!analysisService.isValidSessionId(sessionId)) {
        return res.status(400).json({ error: "Invalid sessionId." });
      }
      const upstream = await analysisService.openFrame(sessionId);
      if (!upstream.ok) {
        return res.status(upstream.status).json({ error: "Frame unavailable." });
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": "image/jpeg",
        "Content-Length": buf.length,
        "Cache-Control": "no-store",
      });
      res.end(buf);
      return undefined;
    }),

    snapshot: wrap(async (req, res) => {
      const filename = String(req.params.filename || "");
      if (!SAFE_SNAPSHOT_REGEX.test(filename)) {
        return res.status(400).json({ error: "Invalid snapshot filename." });
      }
      const root = path.resolve(snapshotDir);
      const resolved = path.resolve(root, filename);
      if (!resolved.startsWith(root) || !fs.existsSync(resolved)) {
        return res.status(404).json({ error: "Snapshot not found." });
      }
      res.setHeader("Content-Type", "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=3600");
      fs.createReadStream(resolved).pipe(res);
      return undefined;
    }),
  };
}
