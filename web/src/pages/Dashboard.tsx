import { useEffect, useState, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { getTrackersWithStats, trackersWithStatsKey } from "../api/tracker";
import { describeBulkSync, useBulkSync } from "../hooks/useBulkSync";
import { useQuery } from "../hooks/useQuery";
import type { QueryRange, TrackerWithStats } from "../types/tracker";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { RangePills } from "../components/common/RangePills";
import { reconcileLayout, type WidgetId } from "../components/dashboard/layout";
import { WIDGETS } from "../components/dashboard/registry";
import { DashboardGrid } from "../components/dashboard/DashboardGrid";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../components/ui/buttonStyles";
import { PENCIL_ICON, PLUS_ICON, REFRESH_ICON } from "../components/ui/sectionIcons";
import queryCache from "../utils/cache";
import { trackerLabel } from "../utils/trackers";
import { rangeFromSetting, rangePresetsWithDefault } from "../utils/ranges";

export function Dashboard() {
  const { settings, updateSetting } = useSettings();
  // Layouts are arranged on a desktop-sized grid; phones get a single column.
  const stacked = !useMediaQuery("(min-width: 768px)");
  const [editingRequested, setEditing] = useState(false);
  const editing = editingRequested && !stacked;

  // Escape leaves edit mode, unless a drag is using it to cancel.
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setEditing(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing]);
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

  const maxRows = useCallback(
    (id: WidgetId, w: number) => WIDGETS[id].fitRows?.(w, { trackersWithStats }),
    [trackersWithStats]
  );
  const isEmpty = !isLoading && trackersWithStats.length === 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">Dashboard</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            What needs attention, and what's changed across your trackers
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <RangePills presets={rangePresetsWithDefault(settings.defaultDashboardRange)} value={range} onChange={setRange} />

          {editing ? (
            <>
              <button
                type="button"
                onClick={() => updateSetting("dashboardLayout", reconcileLayout(undefined))}
                className={SECONDARY_BUTTON_CLASS}
                title="Put every widget back where it started"
              >
                Reset layout
              </button>
              <button type="button" onClick={() => setEditing(false)} className={PRIMARY_BUTTON_CLASS}>
                Done
              </button>
            </>
          ) : (
            <>
              {!stacked && (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  disabled={isEmpty}
                  className={SECONDARY_BUTTON_CLASS}
                  title="Choose which widgets show, where, and how big"
                >
                  <span className="text-slate-500 dark:text-slate-400">{PENCIL_ICON}</span>
                  Customise
                </button>
              )}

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
            </>
          )}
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
        <DashboardGrid
          layout={settings.dashboardLayout}
          editing={editing}
          stacked={stacked}
          maxRows={isFirstLoad ? undefined : maxRows}
          trackersWithStats={trackersWithStats}
          onLayoutChange={(layout) => updateSetting("dashboardLayout", layout)}
          className={`transition-opacity duration-150 ${isUpdating ? "opacity-70" : "opacity-100"}`}
          renderWidget={(placement, size) => {
            const { title, Component } = WIDGETS[placement.id];
            return isFirstLoad ? (
              <div className="h-full min-h-24 rounded-2xl bg-slate-200/60 dark:bg-slate-800/60 animate-pulse" />
            ) : (
              <WidgetErrorBoundary widgetName={title}>
                <Component trackersWithStats={trackersWithStats} range={range} size={size} options={placement.options} />
              </WidgetErrorBoundary>
            );
          }}
        />
      )}
    </div>
  );
}
