import { useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
} from "lucide-react";
import { analyticsApi, API_ORIGIN } from "../services/api";

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VideoPlayerPanel({
  video,
  session,
  settings,
  onSettingsChange,
  workerReachable,
  busyAction,
  actionError,
  onRunAnalysis,
  onPause,
  onResume,
  onStop,
  onReplay,
}) {
  const containerRef = useRef(null);
  const videoRef = useRef(null);
  const [rawMeta, setRawMeta] = useState({ duration: 0, width: 0, height: 0 });
  const [playbackError, setPlaybackError] = useState("");
  const [viewMode, setViewMode] = useState("auto"); // 'auto' | 'raw'

  const status = session?.status || (video ? "Ready" : "No Video");
  const isInitializing = status === "Initializing";
  const isProcessing = status === "Processing";
  const isPaused = status === "Paused";
  const isActive = isInitializing || isProcessing || isPaused;

  const hasAnnotatedOutput = Boolean(session && session.processedFrames > 0);
  const showAnnotated = viewMode === "auto" && (isProcessing || isPaused || hasAnnotatedOutput);

  const srcUrl = video ? `${API_ORIGIN}${video.streamUrl}` : "";

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  const chipClass =
    isProcessing
      ? "online"
      : isPaused || isInitializing
      ? "warning"
      : status === "Failed"
      ? "danger"
      : status === "Completed"
      ? "online"
      : "offline";

  return (
    <section className="card" aria-label="Uploaded Video Player & AI Controls">
      <div className="stream-header">
        <div>
          <h3>Video Player &amp; AI Analysis Controls</h3>
          <p className="muted-sm">
            {video
              ? `${video.originalName}${
                  rawMeta.width ? ` (${rawMeta.width}x${rawMeta.height})` : ""
                } • Duration: ${formatDuration(session?.durationSec || rawMeta.duration)}`
              : "Upload or select a video above to preview and run analysis."}
          </p>
        </div>

        <div className="stream-controls">
          <span className={`status-chip ${chipClass}`}>
            {isInitializing && <Loader2 size={13} className="spin" />}
            <span>{status}</span>
          </span>
          {hasAnnotatedOutput && (
            <select
              aria-label="Player view mode"
              value={viewMode}
              onChange={(e) => setViewMode(e.target.value)}
            >
              <option value="auto">AI Annotated View</option>
              <option value="raw">Original Video</option>
            </select>
          )}
        </div>
      </div>

      {!workerReachable && (
        <div className="error-banner" style={{ margin: "0 0 12px" }} role="alert">
          <AlertCircle size={16} />
          <span>
            Python AI Worker is offline (port 8001). Start it with{" "}
            <code>.\scripts\start-ai-worker.ps1</code> before clicking Run Analysis.
          </span>
        </div>
      )}

      <div className="player-toolbar">
        <button
          type="button"
          className="btn-primary"
          disabled={!video || isActive || Boolean(busyAction) || !workerReachable}
          onClick={() => {
            setViewMode("auto");
            onRunAnalysis();
          }}
        >
          {isInitializing || busyAction === "start" ? (
            <Loader2 size={14} className="spin" />
          ) : (
            <Play size={14} />
          )}
          <span>Run Analysis</span>
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={!isProcessing || Boolean(busyAction)}
          onClick={onPause}
        >
          <Pause size={14} />
          <span>Pause</span>
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={!isPaused || Boolean(busyAction)}
          onClick={onResume}
        >
          <Play size={14} />
          <span>Resume</span>
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={!isActive || Boolean(busyAction)}
          onClick={onStop}
        >
          <Square size={14} />
          <span>Stop</span>
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={!video || isInitializing || Boolean(busyAction) || !workerReachable}
          onClick={() => {
            setViewMode("auto");
            onReplay();
          }}
        >
          <RotateCcw size={14} />
          <span>Replay</span>
        </button>

        <button
          type="button"
          className="btn-secondary"
          disabled={!video}
          onClick={handleFullscreen}
        >
          <Maximize2 size={14} />
          <span>Fullscreen</span>
        </button>
      </div>

      {settings && onSettingsChange && (
        <div className="line-config-bar">
          <label htmlFor="playerLineRatio">
            Counting Line Height: <strong>{Math.round(settings.lineYRatio * 100)}%</strong> (Incoming
            ↓ / Outgoing ↑)
          </label>
          <input
            id="playerLineRatio"
            type="range"
            min="0.15"
            max="0.85"
            step="0.05"
            disabled={isActive}
            value={settings.lineYRatio}
            onChange={(e) =>
              onSettingsChange({ ...settings, lineYRatio: Number.parseFloat(e.target.value) })
            }
          />
        </div>
      )}

      {session && (
        <div className="analysis-metrics-bar">
          <div className="stream-meta" style={{ marginBottom: 8 }}>
            <div>
              <span className="meta-label">Progress</span>
              <span>
                {session.progressPct}% ({session.processedFrames}
                {session.totalFrames ? ` / ${session.totalFrames}` : ""} frames)
              </span>
            </div>
            <div>
              <span className="meta-label">Timeline</span>
              <span>
                {formatDuration(session.currentTimeSec)} / {formatDuration(session.durationSec)}
              </span>
            </div>
            <div>
              <span className="meta-label">Processing FPS</span>
              <span>{Number(session.processingFps || 0).toFixed(1)} FPS</span>
            </div>
            <div>
              <span className="meta-label">Currently Tracked</span>
              <span>{session.currentlyTracked ?? 0}</span>
            </div>
          </div>
          <div className="progress-track" style={{ marginTop: 0, marginBottom: 12 }}>
            <div className="progress-fill" style={{ width: `${session.progressPct || 0}%` }} />
          </div>
        </div>
      )}

      {(actionError || session?.error) && (
        <div className="error-banner" style={{ margin: "0 0 12px" }} role="alert">
          <AlertCircle size={16} />
          <span>{actionError || session?.error}</span>
        </div>
      )}

      <div ref={containerRef} className="video-wrapper" style={{ position: "relative" }}>
        {video && !showAnnotated && !isInitializing && !playbackError && settings && (
          <div
            className="counting-line-preview"
            style={{ top: `${Math.round(settings.lineYRatio * 100)}%` }}
          >
            <span>Virtual Counting Line (In ↓ / Out ↑)</span>
          </div>
        )}
        {!video ? (
          <div className="video-placeholder">
            <Video size={32} />
            <p>Upload an MP4, AVI, or MOV file above to load it into the player.</p>
          </div>
        ) : showAnnotated ? (
          isProcessing ? (
            <img
              key={`stream-${session.sessionId}`}
              src={analyticsApi.getAnalysisStreamUrl(session.sessionId)}
              alt="Live AI annotated vehicle detection stream"
              className="video-player"
            />
          ) : (
            <img
              key={`frame-${session.sessionId}-${session.processedFrames}`}
              src={analyticsApi.getAnalysisFrameUrl(session.sessionId, session.processedFrames)}
              alt="Latest AI annotated video frame"
              className="video-player"
            />
          )
        ) : isInitializing ? (
          <div className="video-placeholder">
            <Loader2 size={32} className="spin text-cyan" />
            <p>Initializing YOLOv8n detector and opening video stream...</p>
          </div>
        ) : playbackError ? (
          <div className="video-placeholder">
            <Video size={32} />
            <p>{playbackError}</p>
          </div>
        ) : (
          <video
            key={srcUrl}
            ref={videoRef}
            src={srcUrl}
            controls
            playsInline
            className="video-player"
            onLoadedMetadata={() => {
              const el = videoRef.current;
              if (!el) return;
              setPlaybackError("");
              setRawMeta({
                duration: el.duration || 0,
                width: el.videoWidth || 0,
                height: el.videoHeight || 0,
              });
            }}
            onError={() =>
              setPlaybackError(
                "Browser cannot preview this codec directly (for example raw AVI). Click Run Analysis to process frames with OpenCV."
              )
            }
          />
        )}
      </div>
    </section>
  );
}
