import { Bike, Bus, Car, Layers, Truck } from "lucide-react";

export function KpiCards({ summary, loading }) {
  const typeMap = Object.fromEntries(
    (summary?.byType || []).map((item) => [item.type, item.count])
  );

  const cards = [
    {
      label: "Total Vehicles Detected",
      value: summary?.totalVehicles ?? 0,
      icon: Layers,
      accent: "accent-slate",
    },
    {
      label: "Total Cars",
      value: typeMap.Car ?? 0,
      icon: Car,
      accent: "accent-blue",
    },
    {
      label: "Total Motorcycles",
      value: typeMap.Motorcycle ?? 0,
      icon: Bike,
      accent: "accent-amber",
    },
    {
      label: "Total Buses",
      value: typeMap.Bus ?? 0,
      icon: Bus,
      accent: "accent-emerald",
    },
    {
      label: "Total Trucks",
      value: typeMap.Truck ?? 0,
      icon: Truck,
      accent: "accent-indigo",
    },
  ];

  return (
    <section className="kpi-grid" aria-label="Vehicle count summary">
      {cards.map(({ label, value, icon: Icon, accent }) => (
        <div key={label} className={`card kpi-card ${accent}`}>
          <div className="kpi-top">
            <span className="kpi-label">{label}</span>
            <span className="kpi-icon">
              <Icon size={18} />
            </span>
          </div>
          <div className="kpi-value">{loading && !summary ? "—" : value}</div>
        </div>
      ))}
    </section>
  );
}
