import { EventsTable } from "../components/EventsTable";
import { FilterBar } from "../components/FilterBar";

export function HistoryPage({
  filters,
  onFiltersChange,
  onResetFilters,
  eventsData,
  loading,
  page,
  onPageChange,
}) {
  return (
    <div className="page-stack">
      <FilterBar filters={filters} onChange={onFiltersChange} onReset={onResetFilters} />
      <EventsTable
        eventsData={eventsData}
        loading={loading}
        page={page}
        onPageChange={onPageChange}
        filters={apiFiltersFromProps(filters)}
        title="Detection History"
      />
    </div>
  );
}

function apiFiltersFromProps(filters = {}) {
  return {
    trackingId: filters.trackingId,
    startDate: filters.startDate,
    endDate: filters.endDate,
    vehicleType: filters.vehicleType,
    vehicleColor: filters.vehicleColor,
    direction: filters.direction,
    sortOrder: filters.sortOrder,
  };
}
