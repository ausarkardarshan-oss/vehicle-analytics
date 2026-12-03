import { Router } from "express";
import multer from "multer";
import { isAllowedVideoFile } from "../services/videoService.js";

export function createVideoRoutes(videoController, videoService, maxUploadMb = 150) {
  const router = Router();

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, videoService.uploadDir),
    filename: (req, file, cb) => {
      const { videoId, storedName } = videoService.generateStoredFilename(file.originalname);
      req.generatedVideoId = videoId;
      cb(null, storedName);
    },
  });

  const upload = multer({
    storage,
    limits: { fileSize: maxUploadMb * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const check = isAllowedVideoFile(file.originalname, file.mimetype);
      if (!check.valid) {
        const err = new Error(check.reason);
        err.statusCode = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  });

  const handleUpload = (req, res, next) => {
    upload.single("video")(req, res, (err) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            error: `File exceeds maximum allowed size of ${maxUploadMb} MB.`,
          });
        }
        return res.status(400).json({ error: err.message });
      }
      return res.status(err.statusCode || 400).json({ error: err.message });
    });
  };

  router.post("/videos/upload", handleUpload, videoController.upload);
  router.get("/videos", videoController.list);
  router.get("/videos/:videoId/file", videoController.streamFile);
  router.delete("/videos/:videoId", videoController.remove);

  return router;
}
