const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api").replace(/\/$/, "");

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== "") {
      sp.set(key, String(val));
    }
  });
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

async function fetchJson(path, params) {
  const url = `${API_BASE}${path}${buildQuery(params)}`;
  const res = await fetch(url);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error) message = errBody.error;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  return res.json();
}

export const API_ORIGIN = API_BASE.replace(/\/api$/, "");

async function postJson(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const analyticsApi = {
  getHealth: () => fetchJson("/health"),
  getSummary: (filters) => fetchJson("/analytics/summary", filters),
  getDaily: (filters) => fetchJson("/analytics/daily", filters),
  getHourly: (filters) => fetchJson("/analytics/hourly", filters),
  getEvents: (params) => fetchJson("/events", params),
  getExportCsvUrl: (filters) => `${API_BASE}/events/export${buildQuery(filters)}`,
  getSessions: (params) => fetchJson("/sessions", params),
  getStreamStatus: () => fetchJson("/stream/status"),
  listVideos: () => fetchJson("/videos"),
  getWorkerHealth: () => fetchJson("/analysis/worker-health"),
  getActiveAnalysis: () => fetchJson("/analysis/active"),
  startAnalysis: (payload, settings) =>
    postJson(
      "/analysis/start",
      typeof payload === "string" ? { sourceType: "upload", videoId: payload, settings } : payload
    ),
  pauseAnalysis: (sessionId) => postJson(`/analysis/${encodeURIComponent(sessionId)}/pause`),
  resumeAnalysis: (sessionId) => postJson(`/analysis/${encodeURIComponent(sessionId)}/resume`),
  stopAnalysis: (sessionId) => postJson(`/analysis/${encodeURIComponent(sessionId)}/stop`),
  getAnalysisStatus: (sessionId) => fetchJson(`/analysis/${encodeURIComponent(sessionId)}/status`),
  getAnalysisStreamUrl: (sessionId) =>
    `${API_BASE}/analysis/${encodeURIComponent(sessionId)}/stream`,
  getAnalysisFrameUrl: (sessionId, bust = 0) =>
    `${API_BASE}/analysis/${encodeURIComponent(sessionId)}/frame?t=${bust}`,
  deleteVideo: async (videoId) => {
    const res = await fetch(`${API_BASE}/videos/${encodeURIComponent(videoId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Delete failed (${res.status})`);
    }
    return res.json();
  },
  uploadVideo: (file, onProgress) =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${API_BASE}/videos/upload`);
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && onProgress) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      };
      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || "{}");
        } catch {
          // ignore
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(data);
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error("Network error during upload."));
      const formData = new FormData();
      formData.append("video", file);
      xhr.send(formData);
    }),
};
