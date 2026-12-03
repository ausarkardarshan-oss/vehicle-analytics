import { useEffect, useMemo, useRef, useState } from "react";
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
  const uploadSectionRef = useRef(null);
  const [uploadedVideos, setUploadedVideos] = useState([]);
  const [selectedSourceKey, setSelectedSourceKey] = useState("sample");
  const [session, setSession] = useState(null);
  const [workerReachable, setWorkerReachable] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [actionError, setActionError] = useState("");

  const sources = useMemo(() => {
    const base = [
      {
        key: "sample",
        id: "sample",
        sourceType: "sample",
        label: "Sample Traffic Feed (car-detection.mp4 — live loop)",
      },
      {
        key: "rtsp",
        id: "rtsp",
        sourceType: "rtsp",
        label: "Live RTSP Camera (rtsp://localhost:8554/traffic)",
      },
    ];
    const uploads = uploadedVideos.map((v) => ({
      key: `upload:${v.videoId}`,
      id: v.videoId,
      sourceType: "upload",
      video: v,
      label: `Uploaded: ${v.originalName}`,
    }));
    return [...base, ...uploads];
  }, [uploadedVideos]);

  const activeSource = useMemo(
    () => sources.find((s) => s.key === selectedSourceKey) || sources[0],
    [sources, selectedSourceKey]
  );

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
        if (actRes.session.videoId === "sample" || actRes.session.videoId === "rtsp") {
          setSelectedSourceKey(actRes.session.videoId);
        } else if (items.some((v) => v.videoId === actRes.session.videoId)) {
          setSelectedSourceKey(`upload:${actRes.session.videoId}`);
        }
      }
    });
  }, [onLiveSessionChange]);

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

  const startForSource = async (src) => {
    if (!src) return;
    const payload =
      src.sourceType === "upload"
        ? { sourceType: "upload", videoId: src.video.videoId, settings }
        : { sourceType: src.sourceType, settings };
    const res = await analyticsApi.startAnalysis(payload);
    setSession(res.session);
    onLiveSessionChange?.(res.session);
  };

  const handleStartStream = async () => {
    setBusyAction("start");
    setActionError("");
    try {
      await startForSource(activeSource);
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
    setBusyAction("replay");
    setActionError("");
    try {
      if (session?.sessionId && ACTIVE_STATES.has(session.status)) {
        await analyticsApi.stopAnalysis(session.sessionId);
      }
      await startForSource(activeSource);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleUploaded = (video) => {
    setUploadedVideos((prev) => [video, ...prev.filter((v) => v.videoId !== video.videoId)]);
    if (!session || !ACTIVE_STATES.has(session.status)) {
      setSelectedSourceKey(`upload:${video.videoId}`);
      setSession(null);
      setActionError("");
    }
  };

  const handleDeleted = (videoId) => {
    setUploadedVideos((prev) => prev.filter((v) => v.videoId !== videoId));
    if (selectedSourceKey === `upload:${videoId}`) {
      setSelectedSourceKey("sample");
    }
  };

  return (
    <div className="page-stack">
      <VideoPlayerPanel
        sources={sources}
        selectedSourceKey={selectedSourceKey}
        onSelectSourceKey={(key) => {
          setSelectedSourceKey(key);
          setSession(null);
          setActionError("");
        }}
        selectedUpload={activeSource?.video || null}
        session={session}
        settings={settings}
        onSettingsChange={onSettingsChange}
        workerReachable={workerReachable}
        busyAction={busyAction}
        actionError={actionError}
        onStartStream={handleStartStream}
        onPause={() => handleControl("pause")}
        onResume={() => handleControl("resume")}
        onStop={() => handleControl("stop")}
        onReplay={handleReplay}
        onScrollToUpload={() =>
          uploadSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
      />
      <LiveSessionAnalytics session={session} alertsEnabled={settings?.alertsEnabled ?? true} />
      <div ref={uploadSectionRef}>
        <VideoUploader
          uploadedVideos={uploadedVideos}
          activeVideo={activeSource?.video || null}
          onUploaded={handleUploaded}
          onSelectVideo={(v) => {
            if (!session || !ACTIVE_STATES.has(session.status)) {
              setSelectedSourceKey(`upload:${v.videoId}`);
              setSession(null);
              setActionError("");
            }
          }}
          onDeleted={handleDeleted}
        />
      </div>
      <LiveStreamPanel streamStatus={streamStatus} />
    </div>
  );
}
