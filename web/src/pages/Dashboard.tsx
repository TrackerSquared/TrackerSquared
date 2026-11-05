import { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { getTrackersWithStats, trackersWithStatsKey } from "../api/tracker";
import { describeBulkSync, useBulkSync } from "../hooks/useBulkSync";
import { useQuery } from "../hooks/useQuery";
import type { QueryRange, TrackerWithStats } from "../types/tracker";
import { TrackerWarningsPill } from "../components/dashboard/TrackerWarningsPill";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { RangePills } from "../components/common/RangePills";
import { widgetRows } from "../components/dashboard/layout";
import { WIDGETS, SIZE_CLASSES, rowClass } from "../components/dashboard/registry";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../components/ui/buttonStyles";
import { PLUS_ICON, REFRESH_ICON } from "../components/ui/sectionIcons";
import queryCache from "../utils/cache";
import { trackerLabel } from "../utils/trackers";
import { rangeFromSetting, rangePresetsWithDefault } from "../utils/ranges";

export function Dashboard() {
  const { settings } = useSettings();
  const [range, setRange] = useState<QueryRange>(() => rangeFromSetting(settings.defaultDashboardRange || "1w"));

  const {
    data: trackersWithStats = [],
    isLoading,
    isUpdating,
    refetch,
  } = useQuery<TrackerWithStats[]>(
    trackersWithStatsKey({ range }),
    () => getTrackersWithStats({ range }),
    { staleTimeMs: 180_000, keepPreviousData: true }
  );

  // Sync all, with a short note under the button once it finishes.
  const { isSyncing: isSyncingAll, results: syncAllResults, run: runSyncAll } = useBulkSync();
  const [syncFeedback, setSyncFeedback] = useState<{ message: string; details: string } | null>(null);
  const syncFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (syncFeedbackTimerRef.current) clearTimeout(syncFeedbackTimerRef.current);
    };
  }, []);

  const showSyncFeedback = useCallback((feedback: { message: string; details: string }, duration: number) => {
    if (syncFeedbackTimerRef.current) clearTimeout(syncFeedbackTimerRef.current);
    setSyncFeedback(feedback);
    syncFeedbackTimerRef.current = setTimeout(() => setSyncFeedback(null), duration);
  }, []);

  const handleRefresh = useCallback(async () => {
    queryCache.invalidate("trackers");
    queryCache.invalidate("trackers_with_stats");
    await refetch(true);
  }, [refetch]);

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

  const isFirstLoad = isLoading && trackersWithStats.length === 0;
  const isEmpty = !isLoading && trackersWithStats.length === 0;
  const placements = settings.dashboardLayout.filter((p) => !p.hidden);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Dashboard</h1>
            <TrackerWarningsPill trackersWithStats={trackersWithStats} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            What needs attention, and what's changed across your trackers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <RangePills presets={rangePresetsWithDefault(settings.defaultDashboardRange)} value={range} onChange={setRange} />

          <button
            type="button"
            onClick={handleRefresh}
            disabled={isUpdating}
            className={SECONDARY_BUTTON_CLASS}
            title="Refresh tracker stats and history"
          >
            <span className={isUpdating ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"}>{REFRESH_ICON}</span>
            Refresh
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={isSyncingAll || trackersWithStats.length === 0}
              className={SECONDARY_BUTTON_CLASS}
              title="Sync every enabled API and qui source on active trackers"
            >
              <span className={isSyncingAll ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"}>{REFRESH_ICON}</span>
              {isSyncingAll ? `Syncing...${syncAllResults.length ? ` (${syncAllResults.length})` : ""}` : "Sync All"}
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

          <Link to="/trackers/new" className={PRIMARY_BUTTON_CLASS}>
            {PLUS_ICON}
            Add Tracker
          </Link>
        </div>
      </div>

      {isEmpty ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">No trackers yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Connect your first tracker to fill the dashboard.</p>
          <Link to="/trackers/new" className={`${PRIMARY_BUTTON_CLASS} mt-4`}>
            {PLUS_ICON}
            Add Tracker
          </Link>
        </div>
      ) : (
        // Fixed row heights from tablet up so mixed-size tiles pack into a
        // tidy grid; "dense" lets small tiles fill gaps left by big ones.
        <div
          className={`grid grid-cols-12 gap-4 grid-flow-row-dense md:auto-rows-[4.5rem] transition-opacity duration-150 ${
            isUpdating ? "opacity-70" : "opacity-100"
          }`}
        >
          {placements.map((placement) => {
            const { title, Component } = WIDGETS[placement.id];
            return (
              <div key={placement.id} className={`min-w-0 ${SIZE_CLASSES[placement.size]} ${rowClass(widgetRows(placement))}`}>
                {isFirstLoad ? (
                  <div className="h-full min-h-24 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
                ) : (
                  <WidgetErrorBoundary widgetName={title}>
                    <Component trackersWithStats={trackersWithStats} range={range} />
                  </WidgetErrorBoundary>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
