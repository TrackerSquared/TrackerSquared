import { useEffect, useState, useCallback, useMemo, useRef, useDeferredValue } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getTrackersWithStats, normalizeQueryRange } from "../api/tracker";
import { describeBulkSync, useBulkSync } from "../hooks/useBulkSync";
import { useQuery } from "../hooks/useQuery";
import type { QueryRange, TrackerWithStats } from "../types/tracker";
import { TrackerCard } from "../ui/TrackerCard";
import { DashboardListItem } from "../components/dashboard/DashboardListItem";
import { SummaryCards } from "../components/dashboard/SummaryCards";
import { TrackerWarningsPill } from "../components/dashboard/TrackerWarningsPill";
import {
  DashboardControls,
  type SortOption,
} from "../components/dashboard/DashboardControls";
import {
  getInitialDashboardSort,
  saveDashboardSort,
} from "../components/dashboard/sort";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { calculateEffectiveBuffer } from "../utils/bonusConversion";
import queryCache from "../utils/cache";
import { trackerLabel } from "../utils/trackers";

export function Dashboard() {
  const { settings, updateSetting } = useSettings();
  const defaultRange: QueryRange =
    settings.defaultDashboardRange === "1m"
      ? "1M"
      : settings.defaultDashboardRange || "1w";

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [range, setRange] = useState<QueryRange>(defaultRange);
  const normalizedRange = normalizeQueryRange(range);
  const statsCacheKey = `trackers_with_stats:${normalizedRange}:::`;

  const {
    data: trackersWithStats = [],
    isLoading,
    isUpdating,
    refetch,
  } = useQuery<TrackerWithStats[]>(
    statsCacheKey,
    () => getTrackersWithStats({ range: normalizedRange }),
    { staleTimeMs: 180_000, keepPreviousData: true }
  );

  // Search & Sort State
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [sortOption, setSortOption] = useState<SortOption>(() =>
    getInitialDashboardSort(searchParams.get("sort"))
  );

  const viewMode = settings.dashboardViewMode || "grid";
  const handleViewModeChange = useCallback(
    (mode: "grid" | "list") => {
      updateSetting("dashboardViewMode", mode);
    },
    [updateSetting]
  );

  const handleSortChange = useCallback(
    (newSort: SortOption) => {
      setSortOption(newSort);
      saveDashboardSort(newSort);
      if (searchParams.has("sort")) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set("sort", newSort);
            return next;
          },
          { replace: true }
        );
      }
    },
    [searchParams, setSearchParams]
  );

  // Sync All State
  const { isSyncing: isSyncingAll, results: syncAllResults, run: runSyncAll } = useBulkSync();
  const [syncFeedback, setSyncFeedback] = useState<{ message: string; details: string } | null>(null);
  const syncFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (syncFeedbackTimerRef.current) {
        clearTimeout(syncFeedbackTimerRef.current);
      }
    };
  }, []);

  const showSyncFeedback = useCallback((feedback: { message: string; details: string }, duration = 3000) => {
    if (syncFeedbackTimerRef.current) {
      clearTimeout(syncFeedbackTimerRef.current);
    }
    setSyncFeedback(feedback);
    syncFeedbackTimerRef.current = setTimeout(() => {
      setSyncFeedback(null);
    }, duration);
  }, []);

  const handleRefresh = useCallback(async () => {
    queryCache.invalidate("trackers");
    queryCache.invalidate("trackers_with_stats");
    await refetch(true);
  }, [refetch]);

  const handleTrackerSync = useCallback(() => {
    refetch(true);
  }, [refetch]);

  const handleRangeChange = (newRange: QueryRange) => {
    if (newRange === range) return;
    setRange(newRange);
  };

  const handleSyncAll = async () => {
    if (isSyncingAll) return;
    setSyncFeedback(null);
    // No IDs: the server syncs every tracker and skips inactive ones itself.
    const summary = await runSyncAll();
    const names = new Map(trackersWithStats.map(({ tracker }) => [tracker.id, trackerLabel(tracker)]));
    const feedback = describeBulkSync(summary, (id) => names.get(id) ?? `Tracker #${id}`);
    showSyncFeedback(feedback, feedback.details ? 8000 : 3500);
    await refetch(true);
  };

  // Filter and Sort Engine
  const filteredAndSortedTrackers = useMemo(() => {
    let result = [...trackersWithStats];

    // Filter by search query (name or url)
    const query = deferredSearchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter(
        ({ tracker }) =>
          tracker.name.toLowerCase().includes(query) ||
          tracker.url.toLowerCase().includes(query)
      );
    }

    // Sort by selected criteria
    result.sort((a, b) => {
      const statsA = a.stats;
      const statsB = b.stats;

      const uploadA = statsA?.current.upload ?? 0;
      const downloadA = statsA?.current.download ?? 0;
      const bufferA = uploadA - downloadA;

      const uploadB = statsB?.current.upload ?? 0;
      const downloadB = statsB?.current.download ?? 0;
      const bufferB = uploadB - downloadB;

      let bufferValA = bufferA;
      let bufferValB = bufferB;

      if (settings.combineBonusAndBuffer) {
        const effA = calculateEffectiveBuffer(
          bufferA,
          statsA?.current.bonus_points ?? null,
          a.tracker.definition?.bonus_conversion?.upload,
          { upload: uploadA, download: downloadA }
        );
        const effB = calculateEffectiveBuffer(
          bufferB,
          statsB?.current.bonus_points ?? null,
          b.tracker.definition?.bonus_conversion?.upload,
          { upload: uploadB, download: downloadB }
        );
        if (effA != null) bufferValA = effA;
        if (effB != null) bufferValB = effB;
      }

      const ratioA =
        downloadA === 0
          ? uploadA > 0
            ? Number.MAX_SAFE_INTEGER
            : 0
          : uploadA / downloadA;
      const ratioB =
        downloadB === 0
          ? uploadB > 0
            ? Number.MAX_SAFE_INTEGER
            : 0
          : uploadB / downloadB;

      switch (sortOption) {
        case "buffer-desc":
          return bufferValB - bufferValA;
        case "buffer-asc":
          return bufferValA - bufferValB;
        case "ratio-desc":
          return ratioB - ratioA;
        case "ratio-asc":
          return ratioA - ratioB;
        case "seedsize-desc": {
          const sizeA = statsA?.current.seedsize ?? 0;
          const sizeB = statsB?.current.seedsize ?? 0;
          return sizeB - sizeA;
        }
        case "seedsize-asc": {
          const sizeA = statsA?.current.seedsize ?? 0;
          const sizeB = statsB?.current.seedsize ?? 0;
          return sizeA - sizeB;
        }
        case "name-asc":
          return a.tracker.name.localeCompare(b.tracker.name);
        case "name-desc":
          return b.tracker.name.localeCompare(a.tracker.name);
        case "sync-desc": {
          const timeA = a.tracker.last_sync
            ? new Date(a.tracker.last_sync).getTime() || 0
            : 0;
          const timeB = b.tracker.last_sync
            ? new Date(b.tracker.last_sync).getTime() || 0
            : 0;
          const diff = timeB - timeA;
          if (diff !== 0) return diff;
          return a.tracker.name.localeCompare(b.tracker.name);
        }
        case "sync-asc": {
          const timeA = a.tracker.last_sync
            ? new Date(a.tracker.last_sync).getTime() || 0
            : 0;
          const timeB = b.tracker.last_sync
            ? new Date(b.tracker.last_sync).getTime() || 0
            : 0;
          const diff = timeA - timeB;
          if (diff !== 0) return diff;
          return a.tracker.name.localeCompare(b.tracker.name);
        }
        default:
          return 0;
      }
    });

    return result;
  }, [trackersWithStats, deferredSearchQuery, sortOption, settings.combineBonusAndBuffer]);

  const rangeVelocityText =
    range === "1d" ? "24-hour" : range === "1M" || range === "1m" || range === "30d" ? "30-day" : "7-day";

  const rangeOptions = useMemo<Array<{ value: QueryRange; label: string; title: string }>>(() => [
    {
      value: "1d",
      label: "24h",
      title: "Last 24 Hours" + (settings.defaultDashboardRange === "1d" ? " (Default)" : ""),
    },
    {
      value: "1w",
      label: "7d",
      title: "Last 7 Days" + (settings.defaultDashboardRange === "1w" ? " (Default)" : ""),
    },
    {
      value: "1M",
      label: "30d",
      title: "Last 30 Days" + (settings.defaultDashboardRange === "1m" ? " (Default)" : ""),
    },
  ], [settings.defaultDashboardRange]);

  // Initial Full-Page Skeleton (Only shown before first load)
  if (isLoading && trackersWithStats.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Header Skeleton */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="h-8 w-40 bg-slate-200 dark:bg-slate-800 rounded-md animate-pulse"></div>
            <div className="h-4 w-64 bg-slate-100 dark:bg-slate-800/60 rounded animate-pulse"></div>
          </div>
          <div className="flex items-center gap-3">
            <div className="h-9 w-28 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse"></div>
            <div className="h-9 w-28 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse"></div>
            <div className="h-9 w-32 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse"></div>
          </div>
        </div>

        {/* 4 Summary Cards Skeleton */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs"
            ></div>
          ))}
        </div>

        {/* Controls Skeleton */}
        <div className="h-14 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs animate-pulse"></div>

        {/* Trackers Skeleton: List or Cards depending on viewMode */}
        {viewMode === "list" ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-xs overflow-hidden">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-pulse"
              >
                {/* Left: Avatar, Name, Status */}
                <div className="flex items-center gap-3.5 min-w-0 md:w-64 lg:w-72 shrink-0">
                  <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0"></div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded"></div>
                      <div className="h-3.5 w-12 bg-slate-100 dark:bg-slate-800/60 rounded-full"></div>
                    </div>
                    <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                  </div>
                </div>

                {/* Center: Key Metrics in Row */}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 flex-1">
                  <div className="space-y-1">
                    <div className="h-2.5 w-8 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    <div className="h-4 w-12 bg-slate-200 dark:bg-slate-800 rounded"></div>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2.5 w-10 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    <div className="h-4 w-20 bg-slate-200 dark:bg-slate-800 rounded"></div>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2.5 w-14 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    <div className="h-4 w-16 bg-slate-200 dark:bg-slate-800 rounded"></div>
                  </div>
                  <div className="hidden sm:block space-y-1">
                    <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    <div className="h-4 w-14 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                  </div>
                </div>

                {/* Right: Quick actions */}
                <div className="flex items-center gap-2 justify-end shrink-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800/60"></div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs animate-pulse space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0"></div>
                    <div className="space-y-1.5">
                      <div className="h-4 w-28 bg-slate-200 dark:bg-slate-800 rounded"></div>
                      <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="h-5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded-full"></div>
                    <div className="h-4 w-12 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                  </div>
                </div>
                <div className="h-16 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800"></div>
                <div className="h-14 bg-slate-50/60 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800"></div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="h-3.5 w-24 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                  <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header with Range Selector, Sync All, and Add Tracker */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              Trackers
            </h1>
            <TrackerWarningsPill trackersWithStats={trackersWithStats} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Overview of ratio, buffer, and {rangeVelocityText} traffic velocity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Time Horizon Range Pill Selector */}
          <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
            {rangeOptions.map((opt) => {
              const isActive = range === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleRangeChange(opt.value)}
                  title={opt.title}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    isActive
                      ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Refresh Data Button */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isUpdating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl shadow-2xs transition-all disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            title="Refresh tracker stats and history"
          >
            <svg
              className={`w-3.5 h-3.5 ${
                isUpdating ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
            <span>Refresh</span>
          </button>

          {/* Sync All Button with Feedback */}
          <div className="relative">
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={isSyncingAll || trackersWithStats.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl shadow-2xs transition-all disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title="Sync every enabled API and qui source on active trackers"
            >
              <svg
                className={`w-3.5 h-3.5 ${
                  isSyncingAll ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"
                }`}
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
                />
              </svg>
              <span>
                {isSyncingAll
                  ? `Syncing...${syncAllResults.length ? ` (${syncAllResults.length})` : ""}`
                  : "Sync All"}
              </span>
            </button>

            {syncFeedback && (
              <div className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium rounded-lg shadow-md border border-slate-800 dark:border-slate-700 max-w-xs">
                <div className="whitespace-nowrap">{syncFeedback.message}</div>
                {syncFeedback.details && (
                  <div className="mt-1 whitespace-pre-line text-rose-300 font-normal">{syncFeedback.details}</div>
                )}
              </div>
            )}
          </div>

          {/* Add Tracker Button */}
          <button
            type="button"
            onClick={() => navigate("/trackers/new")}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <span className="text-sm leading-none font-bold">+</span>
            <span>Add Tracker</span>
          </button>
        </div>
      </div>

      {trackersWithStats.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
          <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg font-bold">
            ⌗
          </div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            No trackers found
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Get started by connecting your first tracker.
          </p>
        </div>
      ) : (
        <div
          className={`space-y-6 transition-opacity duration-150 ${
            isUpdating ? "opacity-70" : "opacity-100"
          }`}
        >
          {/* Standalone Summary Metric Cards */}
          <WidgetErrorBoundary widgetName="Summary Metrics">
            <SummaryCards
              trackersWithStats={trackersWithStats}
              range={range}
            />
          </WidgetErrorBoundary>

          {/* Search & Sort Controls Toolbar */}
          <DashboardControls
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortOption={sortOption}
            onSortChange={handleSortChange}
            totalResults={filteredAndSortedTrackers.length}
            totalTrackers={trackersWithStats.length}
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
          />

          {/* Filtered & Sorted Trackers Display */}
          <WidgetErrorBoundary widgetName="Tracker Grid">
            {filteredAndSortedTrackers.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center shadow-xs">
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3 text-sm font-bold">
                  🔍
                </div>
                <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                  No matching trackers found
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  No trackers matched &quot;{searchQuery}&quot;. Try adjusting your search.
                </p>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="mt-3 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer"
                >
                  Clear Search
                </button>
              </div>
            ) : viewMode === "list" ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 shadow-xs overflow-hidden">
                {filteredAndSortedTrackers.map(({ tracker, stats, sources }) => (
                  <DashboardListItem
                    tracker={tracker}
                    stats={stats}
                    sources={sources}
                    key={tracker.id}
                    onSync={handleTrackerSync}
                  />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredAndSortedTrackers.map(({ tracker, stats, sources }) => (
                  <TrackerCard
                    tracker={tracker}
                    stats={stats}
                    sources={sources}
                    key={tracker.id}
                    onSync={handleTrackerSync}
                  />
                ))}
              </div>
            )}
          </WidgetErrorBoundary>
        </div>
      )}
    </div>
  );
}
