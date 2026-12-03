import {
  Area,
  AreaChart,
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
  Car: "#3b82f6",
  Motorcycle: "#f59e0b",
  Bicycle: "#eab308",
  Bus: "#10b981",
  Truck: "#818cf8",
  Other: "#94a3b8",
};

const VEHICLE_COLOR_HEX = {
  White: "#f1f5f9",
  Black: "#334155",
  Silver: "#cbd5e1",
  Gray: "#64748b",
  Red: "#ef4444",
  Blue: "#3b82f6",
  Green: "#22c55e",
  Yellow: "#eab308",
  Brown: "#a16207",
  Other: "#a855f7",
};

const DIRECTION_COLORS = {
  Incoming: "#38bdf8",
  Outgoing: "#fb923c",
};

const TOOLTIP_STYLE = {
  backgroundColor: "#0f172a",
  border: "1px solid rgba(148, 163, 184, 0.28)",
  borderRadius: "8px",
  color: "#f1f5f9",
  fontSize: "12.5px",
};

export function ChartsSection({ summary, daily, hourly, loading }) {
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
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
              <XAxis dataKey="type" tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                {byType.map((entry) => (
                  <Cell key={entry.type} fill={TYPE_COLORS[entry.type] || "#94a3b8"} />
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
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
              <XAxis dataKey="color" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} stroke="rgba(255,255,255,0.22)" strokeWidth={1}>
                {byColor.map((entry) => (
                  <Cell key={entry.color} fill={VEHICLE_COLOR_HEX[entry.color] || "#a855f7"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Incoming vs Outgoing Vehicles</h3>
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
                innerRadius={54}
                outerRadius={84}
                paddingAngle={4}
              >
                {directions.map((entry) => (
                  <Cell key={entry.direction} fill={DIRECTION_COLORS[entry.direction] || "#64748b"} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ color: "#cbd5e1", fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Vehicles Detected Over Time</h3>
        {daily.length === 0 ? (
          <div className="empty-state">No timeline data for current filter.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={daily} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
              <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Area
                type="monotone"
                dataKey="total"
                name="Total Vehicles"
                stroke="#38bdf8"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#totalGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card chart-card">
        <h3>Hourly Vehicle Statistics (UTC)</h3>
        {hourly.length === 0 ? (
          <div className="empty-state">No hourly data for current filter.</div>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={hourly} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.14)" />
              <XAxis dataKey="hour" tick={{ fill: "#94a3b8", fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 12 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ color: "#cbd5e1", fontSize: 12 }} />
              <Bar dataKey="incoming" name="Incoming" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="outgoing" name="Outgoing" fill="#fb923c" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
