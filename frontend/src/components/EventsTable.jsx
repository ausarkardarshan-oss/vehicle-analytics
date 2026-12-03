import { useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { analyticsApi } from "../services/api";
import { VehicleDetailsPanel } from "./VehicleDetailsPanel";

const COLOR_DOT_HEX = {
  White: "#f8fafc",
  Black: "#0f172a",
  Silver: "#cbd5e1",
  Gray: "#64748b",
  Red: "#ef4444",
  Blue: "#3b82f6",
  Green: "#22c55e",
  Yellow: "#eab308",
  Brown: "#a16207",
  Other: "#a855f7",
};

export function EventsTable({
  eventsData,
  loading,
  page,
  onPageChange,
  filters = {},
  title = "Recent Detection Activity",
}) {
  const [selectedEvent, setSelectedEvent] = useState(null);
  const events = eventsData?.events || [];
  const pagination = eventsData?.pagination || { page: 1, total: 0, totalPages: 1 };

  return (
    <section className="card table-card" aria-label={title}>
      <div className="table-header">
        <div>
          <h3>{title}</h3>
          <span className="muted-sm">
            {pagination.total} recorded crossing events (click a row to inspect details)
          </span>
        </div>
        <div className="pagination">
          <a
            href={analyticsApi.getExportCsvUrl(filters)}
            download="vehicle-events.csv"
            className="btn-secondary"
            style={{ textDecoration: "none" }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            className="btn-icon"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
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
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {loading && events.length === 0 ? (
        <div className="empty-state">Loading vehicle events...</div>
      ) : events.length === 0 ? (
        <div className="empty-state">No vehicle events match the current filters.</div>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Track ID</th>
                <th>Vehicle Type</th>
                <th>Est. Color</th>
                <th>Confidence</th>
                <th>Detection Time</th>
                <th>Direction</th>
                <th>Event Status</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr
                  key={ev.id}
                  className={selectedEvent?.id === ev.id ? "selected-row" : ""}
                  onClick={() => setSelectedEvent(ev)}
                >
                  <td>#{ev.tracking_id}</td>
                  <td>
                    <span className="badge badge-type">{ev.vehicle_type}</span>
                  </td>
                  <td>
                    <span className="color-cell">
                      <span
                        className="color-dot"
                        style={{ backgroundColor: COLOR_DOT_HEX[ev.vehicle_color] || "#a855f7" }}
                      />
                      {ev.vehicle_color}
                    </span>
                  </td>
                  <td>{(Number(ev.confidence) * 100).toFixed(1)}%</td>
                  <td className="muted-sm">{new Date(ev.event_timestamp).toLocaleString()}</td>
                  <td>
                    <span
                      className={`badge ${
                        ev.direction === "Incoming" ? "badge-in" : "badge-out"
                      }`}
                    >
                      {ev.direction}
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-status">Crossed ({ev.source_mode})</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <VehicleDetailsPanel vehicle={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </section>
  );
}
