import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { createApp } from "../src/app.js";
import { createVideoService } from "../src/services/videoService.js";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "va-upload-test-"));

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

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

describe("Video Upload & Management API (Phase 3)", () => {
  const videoService = createVideoService(tmpDir);
  const app = createApp({
    videoService,
    analyticsService: {},
    streamService: { getStreamStatus: async () => ({}) },
    dbHealthCheck: async () => true,
  });

  it("uploads valid MP4, hides server path, streams file, and cleans up on delete", async () => {
    await withServer(app, async (baseUrl) => {
      const form = new FormData();
      const fakeMp4 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], {
        type: "video/mp4",
      });
      form.append("video", fakeMp4, "traffic_clip.mp4");

      const uploadRes = await fetch(`${baseUrl}/api/videos/upload`, {
        method: "POST",
        body: form,
      });
      assert.equal(uploadRes.status, 201);
      const uploaded = await uploadRes.json();
      assert.equal(uploaded.status, "Uploaded");
      assert.equal(uploaded.video.originalName, "traffic_clip.mp4");
      assert.equal(uploaded.video.extension, ".mp4");
      assert.equal("filePath" in uploaded.video, false);
      assert.equal("storedName" in uploaded.video, false);

      const videoId = uploaded.video.videoId;

      const listRes = await fetch(`${baseUrl}/api/videos`);
      assert.equal(listRes.status, 200);
      const listJson = await listRes.json();
      assert.equal(listJson.items.length, 1);
      assert.equal(listJson.items[0].videoId, videoId);

      const fileRes = await fetch(`${baseUrl}/api/videos/${videoId}/file`, {
        headers: { Range: "bytes=0-3" },
      });
      assert.equal(fileRes.status, 206);
      assert.equal(fileRes.headers.get("content-range"), "bytes 0-3/8");

      const delRes = await fetch(`${baseUrl}/api/videos/${videoId}`, {
        method: "DELETE",
      });
      assert.equal(delRes.status, 200);
      const delJson = await delRes.json();
      assert.equal(delJson.deleted, true);
    });
  });

  it("rejects invalid file extensions", async () => {
    await withServer(app, async (baseUrl) => {
      const form = new FormData();
      form.append("video", new Blob(["hello"], { type: "text/plain" }), "notes.txt");

      const res = await fetch(`${baseUrl}/api/videos/upload`, {
        method: "POST",
        body: form,
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.match(body.error, /Unsupported file type/i);
    });
  });
});
