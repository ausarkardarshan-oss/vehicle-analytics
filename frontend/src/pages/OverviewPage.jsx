import { ChartsSection } from "../components/ChartsSection";
import { EventsTable } from "../components/EventsTable";
import { FilterBar } from "../components/FilterBar";
import { KpiCards } from "../components/KpiCards";
import { LiveStreamPanel } from "../components/LiveStreamPanel";

export function OverviewPage({
  filters,
  onFiltersChange,
  onResetFilters,
  summary,
  daily,
  eventsData,
  streamStatus,
  loading,
  page,
  onPageChange,
}) {
  return (
    <div className="page-stack">
      <FilterBar filters={filters} onChange={onFiltersChange} onReset={onResetFilters} />
      <KpiCards summary={summary} loading={loading} />
      <ChartsSection summary={summary} daily={daily} loading={loading} />
      <LiveStreamPanel streamStatus={streamStatus} />
      <EventsTable
        eventsData={eventsData}
        loading={loading}
        page={page}
        onPageChange={onPageChange}
      />
    </div>
  );
}
