import { EventsTable } from "../components/EventsTable";
import { FilterBar } from "../components/FilterBar";

export function EventsPage({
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
        title="Vehicle Crossing Event Log"
      />
    </div>
  );
}
