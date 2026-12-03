import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TYPE_COLORS = {
  Car: "#2563eb",
  Motorcycle: "#d97706",
  Bus: "#059669",
  Truck: "#4f46e5",
  Other: "#64748b",
};

const VEHICLE_COLOR_HEX = {
  White: "#e2e8f0",
  Black: "#1e293b",
  Silver: "#94a3b8",
  Gray: "#64748b",
  Red: "#ef4444",
  Blue: "#3b82f6",
  Green: "#22c55e",
  Yellow: "#eab308",
  Other: "#a855f7",
};

const DIRECTION_COLORS = {
  Incoming: "#0ea5e9",
  Outgoing: "#f97316",
};

export function ChartsSection({ summary, daily, loading }) {
  const byType = summary?.byType || [];
  const byColor = summary?.byColor || [];
  const directions = summary?.directions?.breakdown || [];
  const hasAny = (summary?.totalVehicles ?? 0) > 0;

  if (loading && !summary) {
    return (
      <div className="charts-grid">
        <div className="card chart-card empty-state">Loading analytics charts...</div>
      </div>
    );
  }

  return (
    <section className="charts-grid" aria-label="Analytics charts">
      <div className="card chart-card">
        <h3>Vehicle Type Distribution</h3>
        {!hasAny ? (
          <div className="empty-state">No vehicle events recorded yet.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byType} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="type" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                {byType.map((entry) => (
                  <Cell key={entry.type} fill={TYPE_COLORS[entry.type] || "#64748b"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Vehicle Color Distribution</h3>
        {!hasAny ? (
          <div className="empty-state">No color distribution data yet.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byColor} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="color" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} stroke="#cbd5e1" strokeWidth={1}>
                {byColor.map((entry) => (
                  <Cell key={entry.color} fill={VEHICLE_COLOR_HEX[entry.color] || "#a855f7"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Incoming vs Outgoing</h3>
        {!hasAny ? (
          <div className="empty-state">No directional crossings yet.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={directions}
                dataKey="count"
                nameKey="direction"
                cx="50%"
                cy="50%"
                innerRadius={52}
                outerRadius={82}
                paddingAngle={3}
              >
                {directions.map((entry) => (
                  <Cell key={entry.direction} fill={DIRECTION_COLORS[entry.direction] || "#64748b"} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Daily Crossing Trend (UTC)</h3>
        {daily.length === 0 ? (
          <div className="empty-state">No daily trend data for current filter.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={daily} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="incoming" name="Incoming" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              <Bar dataKey="outgoing" name="Outgoing" fill="#f97316" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
