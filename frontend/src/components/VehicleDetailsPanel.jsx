import { Camera, X } from "lucide-react";
import { API_ORIGIN } from "../services/api";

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

function formatTime(val) {
  if (!val) return "—";
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString();
}

export function VehicleDetailsPanel({ vehicle, onClose }) {
  if (!vehicle) return null;

  const trackId = vehicle.trackingId ?? vehicle.tracking_id;
  const vType = vehicle.vehicleType ?? vehicle.vehicle_type;
  const vColor = vehicle.vehicleColor ?? vehicle.vehicle_color ?? "Other";
  const confidence = vehicle.confidence ?? 0;
  const firstSeen = vehicle.firstSeenAt ?? vehicle.first_seen_at;
  const lastSeen = vehicle.lastSeenAt ?? vehicle.last_seen_at;
  const trackingStatus =
    vehicle.trackingStatus ??
    (vehicle.direction ? `Crossed (${vehicle.source_mode || "recorded"})` : "Tracked");
  const direction = vehicle.direction || "Not crossed yet";
  const eventTs = vehicle.eventTimestamp ?? vehicle.event_timestamp;
  const snapFile = vehicle.snapshotFilename ?? vehicle.snapshot_filename;
  const snapUrl =
    vehicle.snapshotUrl || (snapFile ? `/api/snapshots/${encodeURIComponent(snapFile)}` : null);

  return (
    <section className="details-drawer" aria-label="Detected Vehicle Details">
      <div className="stream-header" style={{ marginBottom: 10 }}>
        <div>
          <h3>Detected Vehicle Details — ID #{trackId}</h3>
          <span className="muted-sm">
            Estimated color may vary with lighting, shadows, reflections, and video compression.
          </span>
        </div>
        {onClose && (
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close details">
            <X size={14} />
          </button>
        )}
      </div>

      <div className="details-layout">
        <div className="details-grid" style={{ flex: 1, marginTop: 0 }}>
          <div>
            <span className="meta-label">Vehicle ID</span>
            <div>#{trackId}</div>
          </div>
          <div>
            <span className="meta-label">Vehicle Type</span>
            <div>
              <span className="badge badge-type">{vType}</span>
            </div>
          </div>
          <div>
            <span className="meta-label">Estimated Color</span>
            <div className="color-cell">
              <span
                className="color-dot"
                style={{ backgroundColor: COLOR_DOT_HEX[vColor] || "#a855f7" }}
              />
              <span>{vColor}</span>
            </div>
          </div>
          <div>
            <span className="meta-label">Confidence</span>
            <div>{(Number(confidence) * 100).toFixed(1)}%</div>
          </div>
          <div>
            <span className="meta-label">Tracking Status</span>
            <div>
              <span className="badge badge-status">{trackingStatus}</span>
            </div>
          </div>
          <div>
            <span className="meta-label">Crossing Direction</span>
            <div>{direction}</div>
          </div>
          <div>
            <span className="meta-label">First Seen</span>
            <div className="muted-sm">{formatTime(firstSeen)}</div>
          </div>
          <div>
            <span className="meta-label">Last Seen</span>
            <div className="muted-sm">{formatTime(lastSeen)}</div>
          </div>
          <div>
            <span className="meta-label">Event Timestamp</span>
            <div className="muted-sm">{formatTime(eventTs)}</div>
          </div>
        </div>

        <div className="snapshot-box">
          {snapUrl ? (
            <img
              src={`${API_ORIGIN}${snapUrl}`}
              alt={`Snapshot for vehicle #${trackId}`}
              className="snapshot-img"
            />
          ) : (
            <div className="snapshot-empty">
              <Camera size={22} />
              <span>No snapshot captured for this record</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
