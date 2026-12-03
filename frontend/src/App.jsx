import { useMemo, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

import { Sidebar } from "./components/Sidebar";
import { useAnalytics } from "./hooks/useAnalytics";
import { EventsPage } from "./pages/EventsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { StreamPage } from "./pages/StreamPage";

const INITIAL_FILTERS = {
  startDateInput: "",
  endDateInput: "",
  startDate: "",
  endDate: "",
  vehicleType: "",
  vehicleColor: "",
  direction: "",
};

export default function App() {
  const [activeTab, setActiveTab] = useState("overview");
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const apiFilters = useMemo(
    () => ({
      startDate: filters.startDate,
      endDate: filters.endDate,
      vehicleType: filters.vehicleType,
      vehicleColor: filters.vehicleColor,
      direction: filters.direction,
    }),
    [filters]
  );

  const { summary, daily, eventsData, streamStatus, loading, error, lastUpdated, refresh } =
    useAnalytics(apiFilters, page, 10, autoRefresh ? 5000 : 0);

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  };

  return (
    <div className="app-shell">
      <Sidebar activeTab={activeTab} onSelectTab={setActiveTab} streamStatus={streamStatus} />

      <div className="main-area">
        <header className="topbar">
          <div>
            <h1>Real-Time Vehicle Analytics</h1>
            <p className="muted-sm">
              PostgreSQL-backed detection, tracking, color estimation &amp; line-crossing counts
            </p>
          </div>

          <div className="topbar-actions">
            {lastUpdated && (
              <span className="muted-sm">Updated {lastUpdated.toLocaleTimeString()}</span>
            )}
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
              />
              <span>Auto-refresh (5s)</span>
            </label>
            <button type="button" className="btn-primary" onClick={refresh} disabled={loading}>
              <RefreshCw size={14} className={loading ? "spin" : ""} />
              <span>Refresh</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="error-banner" role="alert">
            <AlertCircle size={18} />
            <span>{error} — Ensure PostgreSQL and the Express backend (port 5000) are running.</span>
          </div>
        )}

        <main className="content-area">
          {activeTab === "overview" && (
            <OverviewPage
              filters={filters}
              onFiltersChange={handleFiltersChange}
              onResetFilters={handleResetFilters}
              summary={summary}
              daily={daily}
              eventsData={eventsData}
              streamStatus={streamStatus}
              loading={loading}
              page={page}
              onPageChange={setPage}
            />
          )}
          {activeTab === "events" && (
            <EventsPage
              filters={filters}
              onFiltersChange={handleFiltersChange}
              onResetFilters={handleResetFilters}
              eventsData={eventsData}
              loading={loading}
              page={page}
              onPageChange={setPage}
            />
          )}
          {activeTab === "stream" && <StreamPage streamStatus={streamStatus} />}
        </main>
      </div>
    </div>
  );
}
