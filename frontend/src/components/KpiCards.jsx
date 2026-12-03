import { Bike, Bus, Car, Crosshair, Layers, Truck } from "lucide-react";

export function KpiCards({ summary, loading, currentlyTracked = 0 }) {
  const typeMap = Object.fromEntries(
    (summary?.byType || []).map((item) => [item.type, item.count])
  );
  const twoWheelers = (typeMap.Motorcycle ?? 0) + (typeMap.Bicycle ?? 0);

  const cards = [
    {
      label: "Total Vehicles Detected",
      value: summary?.totalVehicles ?? 0,
      sub: "Persisted crossing events",
      icon: Layers,
      accent: "accent-slate",
    },
    {
      label: "Total Cars",
      value: typeMap.Car ?? 0,
      sub: "Passenger cars",
      icon: Car,
      accent: "accent-blue",
    },
    {
      label: "Total Two-Wheelers",
      value: twoWheelers,
      sub: "Motorcycles & bicycles",
      icon: Bike,
      accent: "accent-amber",
    },
    {
      label: "Total Buses",
      value: typeMap.Bus ?? 0,
      sub: "Transit & coaches",
      icon: Bus,
      accent: "accent-emerald",
    },
    {
      label: "Total Trucks",
      value: typeMap.Truck ?? 0,
      sub: "Commercial & freight",
      icon: Truck,
      accent: "accent-indigo",
    },
    {
      label: "Currently Tracked",
      value: currentlyTracked,
      sub: "Active in current frame",
      icon: Crosshair,
      accent: "accent-cyan",
    },
  ];

  return (
    <section className="kpi-grid" aria-label="Vehicle count summary">
      {cards.map(({ label, value, sub, icon: Icon, accent }) => (
        <div key={label} className={`card kpi-card ${accent}`}>
          <div className="kpi-top">
            <span className="kpi-label">{label}</span>
            <span className="kpi-icon">
              <Icon size={18} />
            </span>
          </div>
          <div className="kpi-value">{loading && !summary ? "—" : value}</div>
          <div className="kpi-sub">{sub}</div>
        </div>
      ))}
    </section>
  );
}
