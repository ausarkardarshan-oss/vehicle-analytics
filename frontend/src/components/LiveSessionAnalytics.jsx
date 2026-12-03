import { useEffect, useState } from "react";
import { Bell, CheckCircle2 } from "lucide-react";
import { VehicleDetailsPanel } from "./VehicleDetailsPanel";

export function LiveSessionAnalytics({ session, alertsEnabled = true }) {
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [lastAlert, setLastAlert] = useState(null);

  const recentEvents = session?.recentEvents || [];
  const newestKey = recentEvents[0]
    ? `${session?.sessionId}-${recentEvents[0].tracking_id}-${recentEvents[0].direction}`
    : "";

  useEffect(() => {
    if (!alertsEnabled || !newestKey || !recentEvents[0]) return;
    setLastAlert(recentEvents[0]);
  }, [alertsEnabled, newestKey]);

  if (!session) return null;

  const trackedByType = session.trackedByType || {};
  const crossedByType = session.countsByType || {};
  const crossedByColor = session.countsByColor || {};
  const activeVehicles = session.activeVehicles || [];

  const carsCount = trackedByType.Car ?? crossedByType.Car ?? 0;
  const twoWheelersCount =
    (trackedByType.Motorcycle ?? crossedByType.Motorcycle ?? 0) +
    (trackedByType.Bicycle ?? crossedByType.Bicycle ?? 0);
  const busesCount = trackedByType.Bus ?? crossedByType.Bus ?? 0;
  const trucksCount = trackedByType.Truck ?? crossedByType.Truck ?? 0;

  return (
    <section className="card" aria-label="Live Session Analytics">
      <div className="stream-header">
        <div>
          <h3>Live Session Analytics</h3>
          <p className="muted-sm">
            Distinguishes unique tracked vehicles from line-crossing events and active frame detections.
          </p>
        </div>
        <span className="muted-sm">Session: <code>{session.sessionId}</code></span>
      </div>

      {alertsEnabled && lastAlert && session.status === "Processing" && (
        <div className="alert-toast" role="status">
          <Bell size={15} className="text-cyan" />
          <span>
            New Crossing: <strong>{lastAlert.vehicle_type}</strong> (ID #{lastAlert.tracking_id},{" "}
            {lastAlert.vehicle_color}) — {lastAlert.direction} (
            {(Number(lastAlert.confidence) * 100).toFixed(0)}%)
          </span>
        </div>
      )}

      {session.status === "Completed" && (
        <div className="success-banner" style={{ marginTop: 0, marginBottom: 14 }}>
          <CheckCircle2 size={16} />
          <span>
            Session Completed — Unique Tracked: <strong>{session.uniqueTrackedIds}</strong> | Crossed
            Line: <strong>{session.crossedCount}</strong> (In: {session.incomingCount}, Out:{" "}
            {session.outgoingCount}) | Duration: {Number(session.durationSec || 0).toFixed(1)}s
          </span>
        </div>
      )}

      <div className="kpi-grid" style={{ marginBottom: 16 }}>
        <div className="card kpi-card accent-slate">
          <div className="kpi-label">Unique Tracked</div>
          <div className="kpi-value">{session.uniqueTrackedIds ?? 0}</div>
          <div className="kpi-sub">Distinct IDs assigned</div>
        </div>
        <div className="card kpi-card accent-cyan">
          <div className="kpi-label">Currently Tracked</div>
          <div className="kpi-value">{session.currentlyTracked ?? 0}</div>
          <div className="kpi-sub">Visible in current frame</div>
        </div>
        <div className="card kpi-card accent-emerald">
          <div className="kpi-label">Crossed Line</div>
          <div className="kpi-value">{session.crossedCount ?? 0}</div>
          <div className="kpi-sub">
            In: {session.incomingCount ?? 0} | Out: {session.outgoingCount ?? 0}
          </div>
        </div>
        <div className="card kpi-card accent-blue">
          <div className="kpi-label">Cars</div>
          <div className="kpi-value">{carsCount}</div>
          <div className="kpi-sub">Tracked in session</div>
        </div>
        <div className="card kpi-card accent-amber">
          <div className="kpi-label">Two-Wheelers</div>
          <div className="kpi-value">{twoWheelersCount}</div>
          <div className="kpi-sub">Motorcycles &amp; bicycles</div>
        </div>
        <div className="card kpi-card accent-indigo">
          <div className="kpi-label">Buses / Trucks</div>
          <div className="kpi-value">{busesCount + trucksCount}</div>
          <div className="kpi-sub">
            Bus: {busesCount} | Truck: {trucksCount}
          </div>
        </div>
      </div>

      <div className="charts-grid" style={{ marginBottom: 16 }}>
        <div className="sub-panel">
          <div className="meta-label" style={{ marginBottom: 8 }}>
            Active Vehicles in Frame ({activeVehicles.length}) — Click to inspect
          </div>
          {activeVehicles.length === 0 ? (
            <div className="muted-sm">No vehicles currently tracked in frame.</div>
          ) : (
            <div className="chip-list">
              {activeVehicles.map((v) => (
                <button
                  key={v.trackingId}
                  type="button"
                  className="vehicle-chip"
                  onClick={() => setSelectedVehicle(v)}
                >
                  <span>
                    #{v.trackingId} {v.vehicleType}
                  </span>
                  <span className="muted-sm">
                    {v.vehicleColor} • {(Number(v.confidence) * 100).toFixed(0)}%
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="sub-panel">
          <div className="meta-label" style={{ marginBottom: 8 }}>
            Line-Crossing Distributions
          </div>
          <div className="muted-sm" style={{ marginBottom: 6 }}>
            By Type:{" "}
            {Object.keys(crossedByType).length === 0
              ? "None yet"
              : Object.entries(crossedByType)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" • ")}
          </div>
          <div className="muted-sm">
            By Color:{" "}
            {Object.keys(crossedByColor).length === 0
              ? "None yet"
              : Object.entries(crossedByColor)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" • ")}
          </div>
        </div>
      </div>

      <div className="sub-panel">
        <div className="meta-label" style={{ marginBottom: 8 }}>
          Recent Session Crossing Events ({recentEvents.length}) — Click a row for details &amp;
          snapshot
        </div>
        {recentEvents.length === 0 ? (
          <div className="muted-sm">No vehicles have crossed the virtual line yet in this session.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Track ID</th>
                  <th>Type</th>
                  <th>Est. Color</th>
                  <th>Confidence</th>
                  <th>Direction</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {recentEvents.slice(0, 10).map((ev) => (
                  <tr
                    key={`${ev.tracking_id}-${ev.direction}`}
                    onClick={() => setSelectedVehicle(ev)}
                  >
                    <td>#{ev.tracking_id}</td>
                    <td>
                      <span className="badge badge-type">{ev.vehicle_type}</span>
                    </td>
                    <td>{ev.vehicle_color}</td>
                    <td>{(Number(ev.confidence) * 100).toFixed(1)}%</td>
                    <td>
                      <span
                        className={`badge ${ev.direction === "Incoming" ? "badge-in" : "badge-out"}`}
                      >
                        {ev.direction}
                      </span>
                    </td>
                    <td className="muted-sm">{new Date(ev.event_timestamp).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <VehicleDetailsPanel vehicle={selectedVehicle} onClose={() => setSelectedVehicle(null)} />
    </section>
  );
}
