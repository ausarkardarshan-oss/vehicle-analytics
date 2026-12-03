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

export const analyticsApi = {
  getHealth: () => fetchJson("/health"),
  getSummary: (filters) => fetchJson("/analytics/summary", filters),
  getDaily: (filters) => fetchJson("/analytics/daily", filters),
  getEvents: (params) => fetchJson("/events", params),
  getStreamStatus: () => fetchJson("/stream/status"),
};
