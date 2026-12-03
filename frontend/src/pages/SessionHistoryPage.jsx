import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { analyticsApi } from "../services/api";

export function SessionHistoryPage() {
  const [data, setData] = useState({ sessions: [], pagination: { page: 1, total: 0, totalPages: 1 } });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadSessions = (targetPage = page) => {
    setLoading(true);
    setError("");
    analyticsApi
      .getSessions({ page: targetPage, limit: 15 })
      .then((res) => setData(res))
      .catch((err) => setError(err.message || "Failed to load sessions"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadSessions(page);
  }, [page]);

  const sessions = data.sessions || [];
  const pagination = data.pagination || { page: 1, total: 0, totalPages: 1 };

  return (
    <div className="page-stack">
      <section className="card table-card" aria-label="Analysis Session History">
        <div className="table-header">
          <div>
            <h3>Analysis Session History</h3>
            <span className="muted-sm">
              {pagination.total} recorded analysis sessions from PostgreSQL
            </span>
          </div>
          <div className="pagination">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => loadSessions(page)}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="btn-icon"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="page-label">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              className="btn-icon"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage(page + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {error && <div className="error-banner" style={{ margin: "0 0 12px" }}>{error}</div>}

        {loading && sessions.length === 0 ? (
          <div className="empty-state">Loading session history...</div>
        ) : sessions.length === 0 ? (
          <div className="empty-state">No analysis sessions recorded yet.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Video / Source</th>
                  <th>Status</th>
                  <th>Unique</th>
                  <th>Crossed</th>
                  <th>Cars</th>
                  <th>Two-Wheelers</th>
                  <th>Buses</th>
                  <th>Trucks</th>
                  <th>In / Out</th>
                  <th>Last Activity</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.session_id}>
                    <td>
                      <code>{s.session_id}</code>
                    </td>
                    <td>
                      <div>{s.video_filename || "RTSP / CLI Stream"}</div>
                      <span className="muted-sm">{s.source_mode}</span>
                    </td>
                    <td>
                      <span className="badge badge-status">{s.status || "Recorded"}</span>
                    </td>
                    <td>{s.unique_tracked_ids ?? s.total_vehicles}</td>
                    <td>
                      <strong>{s.total_vehicles}</strong>
                    </td>
                    <td>{s.cars}</td>
                    <td>{s.two_wheelers}</td>
                    <td>{s.buses}</td>
                    <td>{s.trucks}</td>
                    <td>
                      <span className="badge badge-in">{s.incoming}</span>{" "}
                      <span className="badge badge-out">{s.outgoing}</span>
                    </td>
                    <td className="muted-sm">
                      {s.ended_at ? new Date(s.ended_at).toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
