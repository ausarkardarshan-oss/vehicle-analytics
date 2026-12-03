import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const ALLOWED_EXTENSIONS = new Set([".mp4", ".avi", ".mov"]);
const ALLOWED_MIME_TYPES = new Set([
  "video/mp4",
  "video/x-msvideo",
  "video/avi",
  "video/msvideo",
  "video/quicktime",
  "application/octet-stream",
]);

const SAFE_ID_REGEX = /^[a-f0-9-]{8,64}$/i;

export function isAllowedVideoFile(originalName, mimeType) {
  const ext = path.extname(String(originalName || "")).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return { valid: false, reason: "Unsupported file type. Allowed formats: MP4, AVI, MOV." };
  }
  const normalizedMime = String(mimeType || "").toLowerCase();
  if (normalizedMime && !ALLOWED_MIME_TYPES.has(normalizedMime) && !normalizedMime.startsWith("video/")) {
    return { valid: false, reason: `Unsupported MIME type: ${normalizedMime}` };
  }
  return { valid: true, ext };
}

export function createVideoService(uploadDir) {
  fs.mkdirSync(uploadDir, { recursive: true });
  const metadataFile = path.join(uploadDir, ".metadata.json");

  async function readIndex() {
    try {
      const raw = await fsp.readFile(metadataFile, "utf-8");
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  async function writeIndex(index) {
    await fsp.writeFile(metadataFile, JSON.stringify(index, null, 2), "utf-8");
  }

  return {
    uploadDir,

    generateStoredFilename(originalName) {
      const videoId = crypto.randomUUID();
      const ext = path.extname(String(originalName || "")).toLowerCase();
      return { videoId, storedName: `${videoId}${ext}` };
    },

    async registerUpload({ videoId, originalName, storedName, sizeBytes, mimeType }) {
      const index = await readIndex();
      const record = {
        videoId,
        originalName: path.basename(originalName),
        storedName,
        extension: path.extname(storedName).toLowerCase(),
        sizeBytes,
        mimeType,
        uploadedAt: new Date().toISOString(),
        streamUrl: `/api/videos/${videoId}/file`,
      };
      index[videoId] = record;
      await writeIndex(index);
      await this.cleanupExpiredUploads({ excludeVideoId: videoId });
      return this.toPublicRecord(record);
    },

    async cleanupExpiredUploads({ maxAgeHours = 24, maxFiles = 15, excludeVideoId = null } = {}) {
      const index = await readIndex();
      const entries = Object.values(index).sort((a, b) =>
        a.uploadedAt < b.uploadedAt ? 1 : -1
      );
      const cutoff = Date.now() - maxAgeHours * 3600 * 1000;
      let changed = false;

      entries.forEach((rec, idx) => {
        if (rec.videoId === excludeVideoId) return;
        const ageMs = new Date(rec.uploadedAt).getTime();
        const expired = Number.isFinite(ageMs) && ageMs < cutoff;
        const overLimit = idx >= maxFiles;
        if (expired || overLimit) {
          const resolved = path.resolve(uploadDir, rec.storedName);
          if (resolved.startsWith(path.resolve(uploadDir)) && fs.existsSync(resolved)) {
            try {
              fs.unlinkSync(resolved);
            } catch {
              // ignore unlink failures
            }
          }
          delete index[rec.videoId];
          changed = true;
        }
      });

      if (changed) {
        await writeIndex(index);
      }
    },

    toPublicRecord(record) {
      return {
        videoId: record.videoId,
        originalName: record.originalName,
        extension: record.extension,
        sizeBytes: record.sizeBytes,
        mimeType: record.mimeType,
        uploadedAt: record.uploadedAt,
        streamUrl: record.streamUrl,
      };
    },

    async listVideos() {
      const index = await readIndex();
      const active = [];
      let changed = false;
      for (const [id, rec] of Object.entries(index)) {
        const fullPath = path.join(uploadDir, rec.storedName);
        if (fs.existsSync(fullPath)) {
          active.push(this.toPublicRecord(rec));
        } else {
          delete index[id];
          changed = true;
        }
      }
      if (changed) {
        await writeIndex(index);
      }
      return active.sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1));
    },

    async getVideoPath(videoId) {
      if (!SAFE_ID_REGEX.test(String(videoId || ""))) {
        return null;
      }
      const index = await readIndex();
      const rec = index[videoId];
      if (!rec) return null;

      const resolved = path.resolve(uploadDir, rec.storedName);
      if (!resolved.startsWith(path.resolve(uploadDir))) {
        return null;
      }
      if (!fs.existsSync(resolved)) {
        return null;
      }
      return { filePath: resolved, record: rec };
    },

    async deleteVideo(videoId) {
      if (!SAFE_ID_REGEX.test(String(videoId || ""))) {
        return false;
      }
      const index = await readIndex();
      const rec = index[videoId];
      if (!rec) return false;

      const resolved = path.resolve(uploadDir, rec.storedName);
      if (resolved.startsWith(path.resolve(uploadDir)) && fs.existsSync(resolved)) {
        await fsp.unlink(resolved);
      }
      delete index[videoId];
      await writeIndex(index);
      return true;
    },
  };
}
