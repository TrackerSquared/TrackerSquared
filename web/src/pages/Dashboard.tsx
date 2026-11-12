import { usePreviousDataDim } from "../hooks/usePreviousDataDim";
import { refreshAll } from "../api/invalidation";
import { queries } from "../api/queries";
import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { RangePills } from "../components/common/RangePills";
import { reconcileLayout, setWidgetOptions, type WidgetId } from "../components/dashboard/layout";
import { WIDGETS } from "../components/dashboard/registry";
import { DashboardGrid } from "../components/dashboard/DashboardGrid";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { PencilIcon, PlusIcon } from "../components/ui/icons";
import { RefreshButton } from "../components/common/RefreshButton";
import { presetRangeParam, rangeFromSetting, rangePresetsWithDefault } from "../utils/ranges";
import { useUrlState } from "../hooks/useUrlState";
import { buttonClass } from "../components/ui/buttonStyles";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";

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
    isRefetching: isUpdating,
    isPlaceholderData,
    error,
    refetch,
  } = useQuery({ ...queries.trackers.withStats({ range }), placeholderData: keepPreviousData });

  // A new range keeps the last one's figures up, faded, until it lands.
  const previousDataDim = usePreviousDataDim(isPlaceholderData);

  // Refreshes everything on screen, widgets included.
  const handleRefresh = useCallback(() => refreshAll(), []);

  const isFirstLoad = isLoading && trackersWithStats.length === 0;

  const maxRows = useCallback(
    (id: WidgetId, w: number) => WIDGETS[id].fitRows?.(w, { trackersWithStats }),
    [trackersWithStats]
  );
  // A failed first load has no trackers either, but that isn't "no trackers
  // yet": it says what went wrong instead, and the grid waits for a retry.
  const failed = error != null && trackersWithStats.length === 0;
  const isEmpty = !isLoading && !error && trackersWithStats.length === 0;

  return (
    <PageShell>
      <PageHeader
        title="Dashboard"
        subtitle="What needs attention, and what's changed across your trackers"
        actions={
          <>
            <RangePills presets={rangePresetsWithDefault(settings.defaultDashboardRange)} value={range} onChange={(r) => setRange(r)} />

            {editing ? (
              <>
                <Button
                  onClick={() => updateSetting("dashboardLayout", reconcileLayout(undefined))}
                  title="Put every widget back where it started"
                >
                  Reset layout
                </Button>
                <Button variant="primary" onClick={() => setEditing(false)}>
                  Done
                </Button>
              </>
            ) : (
              <>
                {!stacked && (
                  <Button
                    onClick={() => setEditing(true)}
                    disabled={isEmpty || failed}
                    title="Choose which widgets show, where, and how big"
                  >
                    <span className="text-slate-500 dark:text-slate-400"><PencilIcon /></span>
                    Customise
                  </Button>
                )}

                <RefreshButton onClick={handleRefresh} busy={isUpdating} what="tracker stats and history" />

                <Link to="/trackers/new" className={buttonClass("primary")}>
                  <PlusIcon />
                  Add Tracker
                </Link>
              </>
            )}
          </>
        }
      />

      {/* Also shown when a refetch fails over figures already on screen. */}
      {error && (
        <ErrorBanner
          message={
            <>
              <strong className="font-bold">Error loading tracker stats: </strong>
              {error.message || "Failed to load tracker stats"}
            </>
          }
          actionLabel="Retry"
          onAction={() => void refetch()}
        />
      )}

      {failed ? null : isEmpty ? (
        <Card className="p-12 text-center">
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">No trackers yet</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">Connect your first tracker to fill the dashboard.</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Link to="/trackers/new" className={buttonClass("primary")}>
              <PlusIcon />
              Add Tracker
            </Link>
            <Link to="/welcome" className={buttonClass("secondary")}>
              Guided setup
            </Link>
          </div>
        </Card>
      ) : (
        <DashboardGrid
          layout={settings.dashboardLayout}
          editing={editing}
          stacked={stacked}
          maxRows={isFirstLoad ? undefined : maxRows}
          trackersWithStats={trackersWithStats}
          onLayoutChange={(layout) => updateSetting("dashboardLayout", layout)}
          className={previousDataDim}
          renderWidget={(placement, size) => {
            const { title, Component } = WIDGETS[placement.id];
            // Widgets draw straight away, each with its own placeholder until
            // the stats arrive, so there's one loading stage, not two.
            return (
              <WidgetErrorBoundary widgetName={title}>
                <Component
                  trackersWithStats={trackersWithStats}
                  loading={isFirstLoad}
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
    </PageShell>
  );
}
