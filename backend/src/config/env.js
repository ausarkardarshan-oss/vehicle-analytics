import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "../../..");

// Load root .env when running locally; container env vars take precedence if already set
dotenv.config({ path: path.join(projectRoot, ".env") });

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number.parseInt(process.env.BACKEND_PORT || "5000", 10),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  uploadDir: process.env.UPLOAD_DIR || path.join(projectRoot, "data", "uploads"),
  snapshotDir: process.env.SNAPSHOT_DIR || path.join(projectRoot, "data", "snapshots"),
  maxUploadMb: Number.parseInt(process.env.MAX_UPLOAD_MB || "150", 10),
  aiWorkerUrl: process.env.AI_WORKER_URL || "http://localhost:8001",
  pg: {
    host: process.env.POSTGRES_HOST || "localhost",
    port: Number.parseInt(process.env.POSTGRES_PORT || "5432", 10),
    database: process.env.POSTGRES_DB || "vehicle_analytics",
    user: process.env.POSTGRES_USER || "vehicle_user",
    password: process.env.POSTGRES_PASSWORD || "",
  },
  mediamtx: {
    apiUrl: process.env.MEDIAMTX_API_URL || "http://localhost:9997",
    streamPath: process.env.RTSP_STREAM_PATH || "traffic",
    rtspUrl: process.env.RTSP_URL || "rtsp://localhost:8554/traffic",
    hlsUrl: process.env.VITE_HLS_STREAM_URL || "http://localhost:8888/traffic/index.m3u8",
  },
};
