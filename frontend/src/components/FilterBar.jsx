import { RotateCcw } from "lucide-react";

const TYPES = ["", "Car", "Motorcycle", "Bicycle", "Bus", "Truck", "Other"];
const COLORS = [
  "",
  "White",
  "Black",
  "Silver",
  "Gray",
  "Red",
  "Blue",
  "Green",
  "Yellow",
  "Brown",
  "Other",
];
const DIRECTIONS = ["", "Incoming", "Outgoing"];

export function FilterBar({ filters, onChange, onReset }) {
  const updateField = (key) => (e) => {
    onChange({ ...filters, [key]: e.target.value });
  };

  return (
    <section className="card filter-bar" aria-label="Analytics filters">
      <div className="filter-group">
        <label htmlFor="trackingId">Search Track ID</label>
        <input
          id="trackingId"
          type="number"
          min="0"
          placeholder="e.g. 12"
          value={filters.trackingId}
          onChange={updateField("trackingId")}
        />
      </div>

      <div className="filter-group">
        <label htmlFor="startDate">From</label>
        <input
          id="startDate"
          type="datetime-local"
          value={filters.startDateInput}
          onChange={(e) =>
            onChange({
              ...filters,
              startDateInput: e.target.value,
              startDate: e.target.value ? new Date(e.target.value).toISOString() : "",
            })
          }
        />
      </div>

      <div className="filter-group">
        <label htmlFor="endDate">To</label>
        <input
          id="endDate"
          type="datetime-local"
          value={filters.endDateInput}
          onChange={(e) =>
            onChange({
              ...filters,
              endDateInput: e.target.value,
              endDate: e.target.value ? new Date(e.target.value).toISOString() : "",
            })
          }
        />
      </div>

      <div className="filter-group">
        <label htmlFor="vehicleType">Vehicle Type</label>
        <select id="vehicleType" value={filters.vehicleType} onChange={updateField("vehicleType")}>
          {TYPES.map((t) => (
            <option key={t || "all"} value={t}>
              {t || "All Types"}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label htmlFor="vehicleColor">Color</label>
        <select id="vehicleColor" value={filters.vehicleColor} onChange={updateField("vehicleColor")}>
          {COLORS.map((c) => (
            <option key={c || "all"} value={c}>
              {c || "All Colors"}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label htmlFor="direction">Direction</label>
        <select id="direction" value={filters.direction} onChange={updateField("direction")}>
          {DIRECTIONS.map((d) => (
            <option key={d || "all"} value={d}>
              {d || "All Directions"}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-group">
        <label htmlFor="sortOrder">Sort Time</label>
        <select id="sortOrder" value={filters.sortOrder} onChange={updateField("sortOrder")}>
          <option value="desc">Newest First</option>
          <option value="asc">Oldest First</option>
        </select>
      </div>

      <button type="button" className="btn-secondary" onClick={onReset}>
        <RotateCcw size={14} />
        <span>Reset</span>
      </button>
    </section>
  );
}
