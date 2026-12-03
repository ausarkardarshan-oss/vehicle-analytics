import { useCallback, useEffect, useState } from "react";
import { analyticsApi } from "../services/api";

export function useAnalytics(filters, page, limit = 10, autoRefreshMs = 5000) {
  const [summary, setSummary] = useState(null);
  const [daily, setDaily] = useState([]);
  const [hourly, setHourly] = useState([]);
  const [eventsData, setEventsData] = useState({
    events: [],
    pagination: { page: 1, total: 0, totalPages: 1 },
  });
  const [streamStatus, setStreamStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [summaryRes, dailyRes, hourlyRes, eventsRes, streamRes] = await Promise.all([
          analyticsApi.getSummary(filters),
          analyticsApi.getDaily(filters),
          analyticsApi.getHourly(filters),
          analyticsApi.getEvents({ ...filters, page, limit }),
          analyticsApi.getStreamStatus(),
        ]);
        setSummary(summaryRes);
        setDaily(dailyRes.items || []);
        setHourly(hourlyRes.items || []);
        setEventsData(eventsRes);
        setStreamStatus(streamRes);
        setError(null);
        setLastUpdated(new Date());
      } catch (err) {
        setError(err.message || "Failed to load analytics data");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filters, page, limit]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (!autoRefreshMs) return undefined;
    const id = setInterval(() => {
      loadAll(true);
    }, autoRefreshMs);
    return () => clearInterval(id);
  }, [loadAll, autoRefreshMs]);

  return {
    summary,
    daily,
    hourly,
    eventsData,
    streamStatus,
    loading,
    error,
    lastUpdated,
    refresh: () => loadAll(false),
  };
}
