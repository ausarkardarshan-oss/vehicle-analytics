import fs from "node:fs";

const MIME_BY_EXT = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".avi": "video/x-msvideo",
};

export function createVideoController(videoService) {
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  return {
    upload: wrap(async (req, res) => {
      if (!req.file) {
        return res.status(400).json({ error: "No video file provided in field 'video'." });
      }
      const saved = await videoService.registerUpload({
        videoId: req.generatedVideoId,
        originalName: req.file.originalname,
        storedName: req.file.filename,
        sizeBytes: req.file.size,
        mimeType: req.file.mimetype,
      });
      return res.status(201).json({
        status: "Uploaded",
        video: saved,
      });
    }),

    list: wrap(async (_req, res) => {
      const items = await videoService.listVideos();
      res.json({ items });
    }),

    streamFile: wrap(async (req, res) => {
      const found = await videoService.getVideoPath(req.params.videoId);
      if (!found) {
        return res.status(404).json({ error: "Video not found." });
      }
      const { filePath, record } = found;
      const stat = fs.statSync(filePath);
      const total = stat.size;
      const contentType = MIME_BY_EXT[record.extension] || "application/octet-stream";
      const range = req.headers.range;

      if (range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (!match) {
          return res.status(416).send("Invalid range");
        }
        const start = match[1] ? Number.parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
        if (start > end || start >= total) {
          return res.status(416).set("Content-Range", `bytes */${total}`).end();
        }
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
          "Content-Type": contentType,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          "Accept-Ranges": "bytes",
          "Content-Length": total,
          "Content-Type": contentType,
        });
        fs.createReadStream(filePath).pipe(res);
      }
      return undefined;
    }),

    remove: wrap(async (req, res) => {
      const deleted = await videoService.deleteVideo(req.params.videoId);
      if (!deleted) {
        return res.status(404).json({ error: "Video not found." });
      }
      return res.json({ deleted: true, videoId: req.params.videoId });
    }),
  };
}
