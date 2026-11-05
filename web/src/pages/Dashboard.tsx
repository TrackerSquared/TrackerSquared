import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { getTrackersWithStats, trackersWithStatsKey } from "../api/tracker";
import { useQuery } from "../hooks/useQuery";
import type { TrackerWithStats } from "../types/tracker";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { RangePills } from "../components/common/RangePills";
import { reconcileLayout, setWidgetOptions, type WidgetId } from "../components/dashboard/layout";
import { WIDGETS } from "../components/dashboard/registry";
import { DashboardGrid } from "../components/dashboard/DashboardGrid";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS } from "../components/ui/buttonStyles";
import { PENCIL_ICON, PLUS_ICON } from "../components/ui/sectionIcons";
import { RefreshButton } from "../components/common/RefreshButton";
import queryCache from "../utils/cache";
import { presetRangeParam, rangeFromSetting, rangePresetsWithDefault } from "../utils/ranges";
import { useUrlState } from "../hooks/useUrlState";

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
  const [range, setRange] = useUrlState("range", presetRangeParam, rangeFromSetting(settings.defaultDashboardRange || "1w"));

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

  const handleRefresh = useCallback(async () => {
    queryCache.invalidate("trackers");
    queryCache.invalidate("trackers_with_stats");
    await refetch(true);
  }, [refetch]);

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
          <RangePills presets={rangePresetsWithDefault(settings.defaultDashboardRange)} value={range} onChange={(r) => setRange(r)} />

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

              <RefreshButton onClick={handleRefresh} busy={isUpdating} what="tracker stats and history" />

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
                <Component
                  trackersWithStats={trackersWithStats}
                  range={range}
                  size={size}
                  options={placement.options}
                  onOptionsChange={(options) =>
                    updateSetting("dashboardLayout", setWidgetOptions(settings.dashboardLayout, placement.id, options))
                  }
                />
              </WidgetErrorBoundary>
            );
          }}
        />
      )}
    </div>
  );
}
