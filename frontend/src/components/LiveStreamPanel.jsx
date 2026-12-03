import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Radio, VideoOff } from "lucide-react";

export function LiveStreamPanel({ streamStatus }) {
  const videoRef = useRef(null);
  const defaultRawUrl =
    streamStatus?.hlsUrl ||
    import.meta.env.VITE_HLS_STREAM_URL ||
    "http://localhost:8888/traffic/index.m3u8";
  const annotatedUrl = defaultRawUrl.replace(/\/traffic\/index\.m3u8$/, "/traffic_annotated/index.m3u8");

  const [feedMode, setFeedMode] = useState("raw");
  const [playerError, setPlayerError] = useState("");
  const activeUrl = feedMode === "annotated" ? annotatedUrl : defaultRawUrl;
  const isReady =
    feedMode === "annotated"
      ? Boolean(streamStatus?.annotatedReady)
      : Boolean(streamStatus?.ready);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeUrl) return undefined;
    if (!isReady) {
      setPlayerError("");
      return undefined;
    }

    let hls = null;
    setPlayerError("");

    if (Hls.isSupported()) {
      hls = new Hls({ lowLatencyMode: true, backBufferLength: 10 });
      hls.loadSource(activeUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setPlayerError(
            feedMode === "annotated"
              ? "Annotated HLS feed is not currently publishing. Switch to Raw Camera Feed or run AI engine with annotated output."
              : "Unable to play live HLS stream."
          );
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = activeUrl;
    } else {
      setPlayerError("HLS playback is not supported in this browser.");
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [activeUrl, feedMode, isReady]);

  return (
    <section className="card stream-card" aria-label="Live video stream status and preview">
      <div className="stream-header">
        <div>
          <h3>Live Stream Status &amp; Preview</h3>
          <p className="muted-sm">
            {streamStatus?.statusMessage || "Checking MediaMTX stream status..."}
          </p>
        </div>

        <div className="stream-controls">
          <span className={`status-chip ${streamStatus?.ready ? "online" : "offline"}`}>
            <Radio size={14} />
            <span>{streamStatus?.ready ? "Live" : "Offline"}</span>
          </span>
          <select
            aria-label="Stream feed source"
            value={feedMode}
            onChange={(e) => setFeedMode(e.target.value)}
          >
            <option value="raw">Raw RTSP/HLS Feed (traffic)</option>
            <option value="annotated">Annotated AI Feed (traffic_annotated)</option>
          </select>
        </div>
      </div>

      <div className="stream-meta">
        <div>
          <span className="meta-label">RTSP Ingest</span>
          <code>{streamStatus?.rtspUrl || "rtsp://localhost:8554/traffic"}</code>
        </div>
        <div>
          <span className="meta-label">HLS Preview</span>
          <code>{activeUrl}</code>
        </div>
        <div>
          <span className="meta-label">Bytes Received</span>
          <span>{Number(streamStatus?.bytesReceived || 0).toLocaleString()} B</span>
        </div>
        <div>
          <span className="meta-label">Readers</span>
          <span>{streamStatus?.readerCount ?? 0}</span>
        </div>
      </div>

      <div className="video-wrapper">
        {!isReady || playerError ? (
          <div className="video-placeholder">
            <VideoOff size={32} />
            <p>
              {playerError ||
                "No active stream publisher detected. Start FFmpeg with scripts/stream-sample.ps1 to view the live feed."}
            </p>
          </div>
        ) : (
          <video ref={videoRef} controls muted autoPlay playsInline className="video-player" />
        )}
      </div>
    </section>
  );
}
