import { useEffect, useState } from "react";
import { LiveSessionAnalytics } from "../components/LiveSessionAnalytics";
import { LiveStreamPanel } from "../components/LiveStreamPanel";
import { VideoPlayerPanel } from "../components/VideoPlayerPanel";
import { VideoUploader } from "../components/VideoUploader";
import { analyticsApi } from "../services/api";

const ACTIVE_STATES = new Set(["Initializing", "Processing", "Paused"]);

export function VideoAnalysisPage({
  streamStatus,
  settings,
  onSettingsChange,
  onLiveSessionChange,
}) {
  const [uploadedVideos, setUploadedVideos] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);
  const [session, setSession] = useState(null);
  const [workerReachable, setWorkerReachable] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    Promise.all([
      analyticsApi.listVideos().catch(() => ({ items: [] })),
      analyticsApi.getActiveAnalysis().catch(() => ({ workerReachable: false, session: null })),
    ]).then(([vidRes, actRes]) => {
      const items = vidRes.items || [];
      setUploadedVideos(items);
      setWorkerReachable(Boolean(actRes.workerReachable));
      if (actRes.session) {
        setSession(actRes.session);
        onLiveSessionChange?.(actRes.session);
        const matching = items.find((v) => v.videoId === actRes.session.videoId);
        if (matching) setActiveVideo(matching);
      } else if (items.length > 0) {
        setActiveVideo((prev) => prev || items[0]);
      }
    });
  }, [onLiveSessionChange]);

  // Periodically check worker health when idle
  useEffect(() => {
    if (session && ACTIVE_STATES.has(session.status)) return undefined;
    const id = setInterval(() => {
      analyticsApi
        .getWorkerHealth()
        .then((res) => setWorkerReachable(Boolean(res.reachable)))
        .catch(() => setWorkerReachable(false));
    }, 5000);
    return () => clearInterval(id);
  }, [session]);

  // Poll live session metrics while Initializing / Processing / Paused
  useEffect(() => {
    if (!session?.sessionId || !ACTIVE_STATES.has(session.status)) return undefined;
    const id = setInterval(() => {
      analyticsApi
        .getAnalysisStatus(session.sessionId)
        .then((res) => {
          if (res.session) {
            setSession(res.session);
            onLiveSessionChange?.(res.session);
          }
        })
        .catch(() => {});
    }, 750);
    return () => clearInterval(id);
  }, [session?.sessionId, session?.status, onLiveSessionChange]);

  const handleUploaded = (video) => {
    setUploadedVideos((prev) => [video, ...prev.filter((v) => v.videoId !== video.videoId)]);
    if (!session || !ACTIVE_STATES.has(session.status)) {
      setActiveVideo(video);
      setSession(null);
      setActionError("");
    }
  };

  const handleDeleted = (videoId) => {
    setUploadedVideos((prev) => {
      const next = prev.filter((v) => v.videoId !== videoId);
      if (activeVideo?.videoId === videoId) {
        setActiveVideo(next[0] || null);
      }
      return next;
    });
  };

  const handleRun = async () => {
    if (!activeVideo) return;
    setBusyAction("start");
    setActionError("");
    try {
      const res = await analyticsApi.startAnalysis(activeVideo.videoId, settings);
      setSession(res.session);
      onLiveSessionChange?.(res.session);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleControl = async (action) => {
    if (!session?.sessionId) return;
    setBusyAction(action);
    setActionError("");
    try {
      const fn =
        action === "pause"
          ? analyticsApi.pauseAnalysis
          : action === "resume"
          ? analyticsApi.resumeAnalysis
          : analyticsApi.stopAnalysis;
      const res = await fn(session.sessionId);
      setSession(res.session);
      onLiveSessionChange?.(res.session);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleReplay = async () => {
    if (!activeVideo) return;
    setBusyAction("replay");
    setActionError("");
    try {
      if (session?.sessionId && ACTIVE_STATES.has(session.status)) {
        await analyticsApi.stopAnalysis(session.sessionId);
      }
      const res = await analyticsApi.startAnalysis(activeVideo.videoId, settings);
      setSession(res.session);
      onLiveSessionChange?.(res.session);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  return (
    <div className="page-stack">
      <VideoUploader
        uploadedVideos={uploadedVideos}
        activeVideo={activeVideo}
        onUploaded={handleUploaded}
        onSelectVideo={(v) => {
          if (!session || !ACTIVE_STATES.has(session.status)) {
            setActiveVideo(v);
            setSession(null);
            setActionError("");
          }
        }}
        onDeleted={handleDeleted}
      />
      <VideoPlayerPanel
        video={activeVideo}
        session={session}
        settings={settings}
        onSettingsChange={onSettingsChange}
        workerReachable={workerReachable}
        busyAction={busyAction}
        actionError={actionError}
        onRunAnalysis={handleRun}
        onPause={() => handleControl("pause")}
        onResume={() => handleControl("resume")}
        onStop={() => handleControl("stop")}
        onReplay={handleReplay}
      />
      <LiveSessionAnalytics session={session} alertsEnabled={settings?.alertsEnabled ?? true} />
      <LiveStreamPanel streamStatus={streamStatus} />
    </div>
  );
}
