import { useMemo, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";

import { Sidebar } from "./components/Sidebar";
import { useAnalytics } from "./hooks/useAnalytics";
import { HistoryPage } from "./pages/HistoryPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SessionHistoryPage } from "./pages/SessionHistoryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { VideoAnalysisPage } from "./pages/VideoAnalysisPage";

const INITIAL_FILTERS = {
  trackingId: "",
  startDateInput: "",
  endDateInput: "",
  startDate: "",
  endDate: "",
  vehicleType: "",
  vehicleColor: "",
  direction: "",
  sortOrder: "desc",
};

const DEFAULT_SETTINGS = {
  confidenceThreshold: 0.35,
  frameSkip: 2,
  inputWidth: 640,
  inputHeight: 360,
  lineYRatio: 0.6,
  alertsEnabled: true,
};

export default function App() {
  const [activeTab, setActiveTab] = useState("overview");
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [liveSession, setLiveSession] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  const apiFilters = useMemo(
    () => ({
      trackingId: filters.trackingId,
      startDate: filters.startDate,
      endDate: filters.endDate,
      vehicleType: filters.vehicleType,
      vehicleColor: filters.vehicleColor,
      direction: filters.direction,
      sortOrder: filters.sortOrder,
    }),
    [filters]
  );

  const { summary, daily, hourly, eventsData, streamStatus, loading, error, lastUpdated, refresh } =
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
              AI-powered detection, tracking, color estimation &amp; PostgreSQL traffic analytics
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
              hourly={hourly}
              eventsData={eventsData}
              loading={loading}
              page={page}
              onPageChange={setPage}
              currentlyTracked={liveSession?.currentlyTracked ?? 0}
            />
          )}
          {activeTab === "analysis" && (
            <VideoAnalysisPage
              streamStatus={streamStatus}
              settings={settings}
              onSettingsChange={setSettings}
              onLiveSessionChange={setLiveSession}
            />
          )}
          {activeTab === "history" && (
            <HistoryPage
              filters={filters}
              onFiltersChange={handleFiltersChange}
              onResetFilters={handleResetFilters}
              eventsData={eventsData}
              loading={loading}
              page={page}
              onPageChange={setPage}
            />
          )}
          {activeTab === "sessions" && <SessionHistoryPage />}
          {activeTab === "settings" && (
            <SettingsPage
              settings={settings}
              onChange={setSettings}
              onReset={() => setSettings(DEFAULT_SETTINGS)}
            />
          )}
        </main>
      </div>
    </div>
  );
}
