import { ChartsSection } from "../components/ChartsSection";
import { EventsTable } from "../components/EventsTable";
import { FilterBar } from "../components/FilterBar";
import { KpiCards } from "../components/KpiCards";

export function OverviewPage({
  filters,
  onFiltersChange,
  onResetFilters,
  summary,
  daily,
  hourly,
  eventsData,
  loading,
  page,
  onPageChange,
  currentlyTracked = 0,
}) {
  return (
    <div className="page-stack">
      <FilterBar filters={filters} onChange={onFiltersChange} onReset={onResetFilters} />
      <KpiCards summary={summary} loading={loading} currentlyTracked={currentlyTracked} />
      <ChartsSection summary={summary} daily={daily} hourly={hourly} loading={loading} />
      <EventsTable
        eventsData={eventsData}
        loading={loading}
        page={page}
        onPageChange={onPageChange}
        filters={{
          trackingId: filters.trackingId,
          startDate: filters.startDate,
          endDate: filters.endDate,
          vehicleType: filters.vehicleType,
          vehicleColor: filters.vehicleColor,
          direction: filters.direction,
          sortOrder: filters.sortOrder,
        }}
      />
    </div>
  );
}
