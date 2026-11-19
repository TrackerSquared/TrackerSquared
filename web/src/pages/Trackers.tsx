import { usePreviousDataDim } from "../hooks/usePreviousDataDim";
import { refreshAll } from "../api/invalidation";
import { queries } from "../api/queries";
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  updateTracker,
  deleteTracker,
} from "../api/tracker";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { describeSyncError, syncTrackerSources } from "../api/sources";
import { describeBulkSync, useBulkSync } from "../hooks/useBulkSync";
import { DATA_SOURCES, SOURCE_LABELS, TRACKER_HEALTH_VALUES, healthSeverity, matchesHealth, trackerHealth } from "../utils/sources";
import { useToast } from "../context/ToastContext";
import type { Tracker, TrackerWithStats } from "../types/tracker";
import { TrackersHeader } from "../components/trackers/TrackersHeader";
import {
  TrackersToolbar,
  type StatusFilter,
  type SourceFilter,
  type HealthFilter,
  type TableSortOption,
} from "../components/trackers/TrackersToolbar";
import {
  getInitialVisibleColumns,
  saveVisibleColumns,
  COLUMNS,
  type ColumnKey,
} from "../components/trackers/columns";
import { TrackersTable } from "../components/trackers/TrackersTable";
import { TrackersBatchBar } from "../components/trackers/TrackersBatchBar";
import { BATCH_BAR_SPACE_CLASS } from "../components/common/BatchBar";
import { DeleteTrackerDialog } from "../components/trackers/DeleteTrackerDialog";
import { TrackerEditDrawer } from "../ui/TrackerEditDrawer";
import { useSettings } from "../context/SettingsContext";
import { usePathwayTrackers } from "../hooks/usePathways";
import { pathwayTrackerPath } from "../utils/pathwayDirectory";
import { TRACKER_SORT_FIELDS, parseTrackerSortOption } from "../components/trackers/sort";
import {
  TRACKERS_VIEWS,
  compareMetric,
  isMetricColumn,
  metricValue,
  type TrackersView,
} from "../components/trackers/metricValues";
import { trackerLabel as labelOf } from "../utils/trackers";
import { useUrlState } from "../hooks/useUrlState";
import { oneOfParam, storageKey, stringParam } from "../utils/viewState";
import { PageShell } from "../components/ui/PageShell";

const STATUS_PARAM = oneOfParam<StatusFilter>(["all", "active", "paused"]);
const SOURCE_PARAM = oneOfParam<SourceFilter>(["all", "none", ...DATA_SOURCES]);
const HEALTH_PARAM = oneOfParam<HealthFilter>(["all", "attention", ...TRACKER_HEALTH_VALUES]);
const SORT_PARAM = oneOfParam<TableSortOption>(
  TRACKER_SORT_FIELDS.flatMap(({ field }): TableSortOption[] => [`${field}-desc`, `${field}-asc`])
);
const VIEW_PARAM = oneOfParam<TrackersView>(TRACKERS_VIEWS);
const SORT_KEY = storageKey("trackers", "sort");

export function Trackers() {
  const { settings } = useSettings();
  // Current shows the latest values; a range shows how much each one changed.
  const [view, setView] = useUrlState("range", VIEW_PARAM, "current");
  // The server fills each field of `current` from the newest datapoint that
  // has it, but only looks inside the range. Current asks for all time, so a
  // field that hasn't been reported lately still shows its last known value.
  const range = view === "current" ? "all" : view;
  const queryClient = useQueryClient();
  const {
    data: trackersWithStats = [],
    isLoading,
    isRefetching: isQueryUpdating,
    isPlaceholderData,
    error: loadError,
    refetch,
  } = useQuery({ ...queries.trackers.withStats({ range }), placeholderData: keepPreviousData });
  const setTrackersWithStats = useCallback(
    (update: (prev: TrackerWithStats[] | undefined) => TrackerWithStats[]) =>
      queryClient.setQueryData(queries.trackers.withStats({ range }).queryKey, update),
    [queryClient, range]
  );

  const [isUpdatingState, setIsUpdating] = useState(false);
  // Fades the table while a new view loads or a batch change is saving.
  // A background refresh leaves it alone; the Refresh button spins instead.
  const tableDim = usePreviousDataDim(isPlaceholderData || isUpdatingState);

  // Column Visibility State
  const [visibleColumns, setVisibleColumns] = useState<Set<ColumnKey>>(
    getInitialVisibleColumns
  );

  const handleToggleColumn = (key: ColumnKey) => {
    setVisibleColumns((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        if (next.size > 1) next.delete(key);
      } else {
        next.add(key);
      }
      saveVisibleColumns(next);
      return next;
    });
  };

  const handleResetColumns = () => {
    const defaults = new Set<ColumnKey>(
      COLUMNS.filter((c) => c.defaultVisible).map((c) => c.key)
    );
    setVisibleColumns(defaults);
    saveVisibleColumns(defaults);
  };

  // Search, filters and sort live in the URL, so they survive opening a
  // tracker and coming back, and a link shows the same list.
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
  const [statusFilter, setStatusFilter] = useUrlState("status", STATUS_PARAM, "all");
  const [sourceFilter, setSourceFilter] = useUrlState("source", SOURCE_PARAM, "all");
  const [healthFilter, setHealthFilter] = useUrlState("health", HEALTH_PARAM, "all");
  const [sortOption, setSortOption] = useUrlState("sort", SORT_PARAM, "buffer-desc", { remember: SORT_KEY });

  const handleSearchChange = useCallback((query: string) => setSearchQuery(query), [setSearchQuery]);
  const handleStatusFilterChange = useCallback((v: StatusFilter) => setStatusFilter(v), [setStatusFilter]);
  const handleSourceFilterChange = useCallback((v: SourceFilter) => setSourceFilter(v), [setSourceFilter]);
  const handleHealthFilterChange = useCallback((v: HealthFilter) => setHealthFilter(v), [setHealthFilter]);
  const handleSortChange = useCallback((v: TableSortOption) => setSortOption(v), [setSortOption]);

  const handleResetFilters = useCallback(() => {
    setSearchQuery("", { clear: ["status", "source", "health"] });
  }, [setSearchQuery]);

  // Selection State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Action & Sync States
  const [syncingIds, setSyncingIds] = useState<Set<string>>(new Set());
  const [syncFeedbackMap, setSyncFeedbackMap] = useState<Map<string, string>>(
    new Map()
  );
  const { isSyncing: isBulkSyncing, run: runBulkSync } = useBulkSync();
  const feedbackTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = feedbackTimersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Runs fn after ms, and cancels it if the page unmounts first.
  const later = useCallback((fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      feedbackTimersRef.current.delete(timer);
      fn();
    }, ms);
    feedbackTimersRef.current.add(timer);
  }, []);

  const trackerLabel = useCallback(
    (id: string) => {
      const tracker = trackersWithStats.find((t) => t.tracker.slug === id)?.tracker;
      return tracker ? labelOf(tracker) : id;
    },
    [trackersWithStats]
  );

  // Modals State
  const [editingTracker, setEditingTracker] = useState<Tracker | null>(null);
  const [deletingTrackers, setDeletingTrackers] = useState<Tracker[] | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Centralized Toasts
  const toast = useToast();
  const addToast = useCallback(
    ({ type, title, message }: { type: "success" | "error" | "info"; title?: string; message: string }) => {
      const fullMsg = title ? `${title}: ${message}` : message;
      if (type === "success") {
        toast.success(fullMsg);
      } else if (type === "error") {
        toast.error(fullMsg);
      } else {
        toast.info(fullMsg);
      }
    },
    [toast]
  );

  // Each failed load gets its own error, so this toasts once per failure.
  useEffect(() => {
    if (!loadError) return;
    console.error("Failed to fetch trackers", loadError);
    addToast({ type: "error", title: "Network Error", message: "Failed to fetch trackers from backend." });
  }, [loadError, addToast]);

  const handleViewChange = (next: TrackersView) => {
    if (next === view) return;
    setView(next);
  };

  // Reloads what the server already has. Syncing is per row or per selection.
  const handleRefresh = () => refreshAll();

  // Sync Individual Tracker: each enabled api/qui source, one after another.
  const handleSyncTracker = async (id: string) => {
    const target = trackersWithStats.find((t) => t.tracker.slug === id);
    if (!target || syncingIds.has(id)) return;

    setSyncingIds((prev) => new Set(prev).add(id));
    setSyncFeedbackMap((prev) => {
      const next = new Map(prev);
      next.delete(id);
      return next;
    });

    const results = await syncTrackerSources(id, target.sources);
    const failures = results.filter((r) => !r.ok);
    const feedback =
      failures.length === 0
        ? "Synced"
        : failures.map((f) => `${SOURCE_LABELS[f.source]}: ${describeSyncError(f.error)}`).join(", ");

    setSyncFeedbackMap((prev) => new Map(prev).set(id, feedback));
    later(() => {
      setSyncFeedbackMap((prev) => {
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    }, 3000);
    setSyncingIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (failures.length < results.length) await refetch();
  };

  // Selection handlers
  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Batch Operations
  const handleSyncSelected = async () => {
    if (isBulkSyncing || selectedIds.size === 0) return;
    const summary = await runBulkSync([...selectedIds]);
    const { message, details } = describeBulkSync(summary, trackerLabel);
    addToast({
      type: summary && summary.failed === 0 && summary.completed ? "success" : "error",
      title: "Batch Sync",
      message: details ? `${message}. ${details.replace(/\n/g, "; ")}` : message,
    });
    await refetch();
  };

  const handleBatchStatus = async (active: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setIsUpdating(true);
    try {
      await Promise.all(ids.map((id) => updateTracker(id, { is_active: active })));
      setTrackersWithStats((prev) =>
        (prev ?? []).map((item) =>
          selectedIds.has(item.tracker.slug)
            ? { ...item, tracker: { ...item.tracker, is_active: active } }
            : item
        )
      );
      addToast({
        type: "success",
        title: active ? "Trackers Enabled" : "Trackers Disabled",
        message: `${active ? "Enabled" : "Disabled"} ${ids.length} tracker(s).`,
      });
    } catch (err) {
      console.error("Batch status update failed", err);
      addToast({
        type: "error",
        title: "Batch Update Failed",
        message: "Failed to update some trackers.",
      });
      // Some may have changed before one failed, so reload what the server has.
      await refetch();
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTrackers || deletingTrackers.length === 0) return;
    setIsDeleting(true);

    try {
      const ids = deletingTrackers.map((t) => t.slug);
      await Promise.all(ids.map((id) => deleteTracker(id)));

      // Remove from state
      setTrackersWithStats((prev) =>
        (prev ?? []).filter((t) => !ids.includes(t.tracker.slug))
      );
      setSelectedIds((prev) => {
        const next = new Set(prev);
        ids.forEach((id) => next.delete(id));
        return next;
      });

      addToast({
        type: "success",
        title: "Trackers Deleted",
        message: `Successfully deleted ${ids.length} tracker(s).`,
      });
      setDeletingTrackers(null);
    } catch (err) {
      console.error("Failed to delete tracker(s)", err);
      addToast({
        type: "error",
        title: "Delete Failed",
        message: "Failed to delete one or more trackers.",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Filter & Sort Engine
  const filteredAndSortedTrackers = useMemo(() => {
    let result = [...trackersWithStats];

    // 1. Search Query (name, url, abbreviation)
    const query = searchQuery.trim().toLowerCase();
    if (query) {
      result = result.filter(({ tracker }) => {
        const matchName = tracker.name?.toLowerCase().includes(query);
        const matchUrl = tracker.url?.toLowerCase().includes(query);
        const matchAbbr = labelOf(tracker).toLowerCase().includes(query);
        return matchName || matchUrl || matchAbbr;
      });
    }

    // 2. Status Filter
    if (statusFilter === "active") {
      result = result.filter(({ tracker }) => tracker.is_active);
    } else if (statusFilter === "paused") {
      result = result.filter(({ tracker }) => !tracker.is_active);
    }

    // 3. Data Source Filter
    if (sourceFilter === "none") {
      result = result.filter(({ sources }) => sources.length === 0);
    } else if (sourceFilter !== "all") {
      result = result.filter(({ sources }) => sources.some((s) => s.source === sourceFilter));
    }

    // 4. Source Health Filter (paused trackers have no health, so never match)
    if (healthFilter !== "all") {
      result = result.filter(({ tracker, sources }) =>
        matchesHealth(tracker.is_active, sources, healthFilter)
      );
    }

    // 5. Sorting. Metric columns sort by what they show.
    const { field, direction } = parseTrackerSortOption(sortOption);
    const combine = settings.combineBonusAndBuffer;
    result.sort((a, b) => {
      if (isMetricColumn(field)) {
        return compareMetric(metricValue(field, a, view, combine), metricValue(field, b, view, combine), direction);
      }
      if (field === "name") {
        const diff = a.tracker.name.localeCompare(b.tracker.name);
        return direction === "asc" ? diff : -diff;
      }
      if (field === "sync") {
        const time = (t: TrackerWithStats) => new Date(t.tracker.last_sync).getTime() || 0;
        return compareMetric(time(a), time(b), direction);
      }
      // health
      return compareMetric(
        healthSeverity(trackerHealth(a.tracker.is_active, a.sources)),
        healthSeverity(trackerHealth(b.tracker.is_active, b.sources)),
        direction
      );
    });

    return result;
  }, [
    trackersWithStats,
    searchQuery,
    statusFilter,
    sourceFilter,
    healthFilter,
    sortOption,
    settings.combineBonusAndBuffer,
    view,
  ]);

  const handleToggleSelectAll = () => {
    if (
      trackersWithStats.length > 0 &&
      trackersWithStats.every(({ tracker }) => selectedIds.has(tracker.slug))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAndSortedTrackers.map((t) => t.tracker.slug)));
    }
  };

  const selectedAnyActive = trackersWithStats.some(
    ({ tracker }) => selectedIds.has(tracker.slug) && tracker.is_active
  );

  // Pathways pages are keyed by the dataset's name for the definition.
  const { findByName: findPathwayTracker } = usePathwayTrackers();
  const pathwayPathFor = useCallback(
    (tracker: Tracker) => {
      const entry = findPathwayTracker(tracker.definition?.name);
      return entry ? pathwayTrackerPath(entry.name) : null;
    },
    [findPathwayTracker]
  );

  return (
    <PageShell className={BATCH_BAR_SPACE_CLASS}>
      {/* Header & KPI Summary Ribbon */}
      <TrackersHeader
        trackersWithStats={trackersWithStats}
        view={view}
        isShowingAttention={healthFilter === "attention"}
        onToggleAttention={() => setHealthFilter(healthFilter === "attention" ? "all" : "attention")}
        onViewChange={handleViewChange}
        isRefreshing={isQueryUpdating}
        onRefresh={handleRefresh}
        onAddTracker={() => navigate("/trackers/new")}
        isLoading={isLoading}
      />

      {/* Filter and Sort Toolbar */}
      <TrackersToolbar
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        statusFilter={statusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        sourceFilter={sourceFilter}
        onSourceFilterChange={handleSourceFilterChange}
        healthFilter={healthFilter}
        onHealthFilterChange={handleHealthFilterChange}
        sortOption={sortOption}
        onSortChange={handleSortChange}
        visibleColumns={visibleColumns}
        onToggleColumn={handleToggleColumn}
        onResetColumns={handleResetColumns}
        totalFiltered={filteredAndSortedTrackers.length}
        totalCount={trackersWithStats.length}
      />

      {/* Interactive Data Table */}
      <div className={tableDim}>
        <TrackersTable
          trackersWithStats={filteredAndSortedTrackers}
          view={view}
          visibleColumns={visibleColumns}
          selectedIds={selectedIds}
          syncingIds={syncingIds}
          syncFeedbackMap={syncFeedbackMap}
          sortOption={sortOption}
          onSortChange={handleSortChange}
          onToggleSelectAll={handleToggleSelectAll}
          onToggleSelect={handleToggleSelect}
          onSyncTracker={handleSyncTracker}
          pathwayPathFor={pathwayPathFor}
          onEditTracker={setEditingTracker}
          onDeleteTracker={(t) => setDeletingTrackers([t])}
          onResetFilters={handleResetFilters}
          onAddTracker={() => navigate("/trackers/new")}
          totalTrackersCount={trackersWithStats.length}
          isLoading={isLoading}
        />
      </div>

      {/* Batch Operations Action Bar */}
      <TrackersBatchBar
        selectedCount={selectedIds.size}
        anyActive={selectedAnyActive}
        isSyncing={isBulkSyncing}
        isUpdating={isUpdatingState}
        onSyncSelected={handleSyncSelected}
        onSetActive={handleBatchStatus}
        onDeleteSelected={() => {
          const selectedTrackers = trackersWithStats
            .filter((t) => selectedIds.has(t.tracker.slug))
            .map((t) => t.tracker);
          setDeletingTrackers(selectedTrackers);
        }}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {/* Modals */}
      <TrackerEditDrawer
        tracker={editingTracker}
        onClose={() => setEditingTracker(null)}
        onSaved={() => refetch()}
        onDeleted={() => refetch()}
      />

      {deletingTrackers && (
        <DeleteTrackerDialog
          isOpen={true}
          trackerNames={deletingTrackers.map((t) => t.name)}
          isDeleting={isDeleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeletingTrackers(null)}
        />
      )}
    </PageShell>
  );
}
