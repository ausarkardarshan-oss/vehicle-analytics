import { Activity, Car, ListOrdered, Radio, Video } from "lucide-react";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "events", label: "Vehicle Events", icon: ListOrdered },
  { id: "stream", label: "Live Stream", icon: Video },
];

export function Sidebar({ activeTab, onSelectTab, streamStatus }) {
  const isLive = Boolean(streamStatus?.ready);

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand-icon">
          <Car size={20} />
        </div>
        <div>
          <div className="brand-title">Vehicle Analytics</div>
          <div className="brand-sub">CPU Pipeline Monitor</div>
        </div>
      </div>

      <nav className="sidebar-nav" aria-label="Primary navigation">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => onSelectTab(id)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="stream-pill">
          <Radio size={14} className={isLive ? "text-green" : "text-muted"} />
          <span>{isLive ? "Stream Online" : "Stream Standby"}</span>
        </div>
        <div className="engine-note">Mode: OpenCV + YOLOv8 (CPU)</div>
      </div>
    </aside>
  );
}
