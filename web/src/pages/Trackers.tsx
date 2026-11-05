import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  getTrackersWithStats,
  trackersWithStatsKey,
  updateTracker,
  deleteTracker,
} from "../api/tracker";
import { useQuery } from "../hooks/useQuery";
import { describeSyncError, syncTrackerSources } from "../api/sources";
import { describeBulkSync, useBulkSync } from "../hooks/useBulkSync";
import { SOURCE_LABELS, healthSeverity, isDataSource, isTrackerHealth, matchesHealth, trackerHealth } from "../utils/sources";
import {
  getTrackerIndexers,
  saveTrackerIndexers,
  setTrackerIndexersActive,
  getProwlarrCredentials,
} from "../api/prowlarr";
import { useToast } from "../context/ToastContext";
import type { QueryRange, Tracker, TrackerWithStats } from "../types/tracker";
import { TrackersHeader } from "../components/trackers/TrackersHeader";
import {
  TrackersToolbar,
  type StatusFilter,
  type ProwlarrFilter,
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
import { TrackersSkeleton } from "../components/trackers/TrackersSkeleton";
import { DeleteTrackerDialog } from "../components/trackers/DeleteTrackerDialog";
import { TrackerEditDrawer } from "../ui/TrackerEditDrawer";
import type { TrackerEditTab } from "../ui/tracker-settings/editTabs";
import { LinkIndexersDrawer } from "../ui/prowlarr/LinkIndexersDrawer";
import { useSettings } from "../context/SettingsContext";
import { calculateEffectiveBuffer } from "../utils/bonusConversion";
import { trackerLabel as labelOf } from "../utils/trackers";
import { rangeFromSetting } from "../utils/ranges";

interface ProwlarrInfo {
  count: number;
  anyActive: boolean;
  indexerIds: number[];
}

export function Trackers() {
  const { settings } = useSettings();
  const defaultRange = rangeFromSetting(settings.defaultDashboardRange || "1w");
  const [range, setRange] = useState<QueryRange>(defaultRange);
  const cacheKey = trackersWithStatsKey({ range });

  const {
    data: trackersWithStats = [],
    isLoading,
    isUpdating: isQueryUpdating,
    refetch,
    setData: setTrackersWithStats,
  } = useQuery<TrackerWithStats[]>(
    cacheKey,
    () => getTrackersWithStats({ range }),
    {
      keepPreviousData: true,
      onError: (err) => {
        console.error("Failed to fetch trackers", err);
        addToast({
          type: "error",
          title: "Network Error",
          message: "Failed to fetch trackers from backend.",
        });
      },
    }
  );

  const [prowlarrInfoMap, setProwlarrInfoMap] = useState<Map<number, ProwlarrInfo>>(
    new Map()
  );
  const [isUpdatingState, setIsUpdating] = useState(false);
  const isUpdating = isQueryUpdating || isUpdatingState;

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

  // Search & Filter State derived from URL search params (persists through detail view navigation and browser back/forward)
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const searchQuery = searchParams.get("q") ?? "";

  const rawStatus = searchParams.get("status");
  const statusFilter: StatusFilter =
    rawStatus === "active" || rawStatus === "paused" ? rawStatus : "all";

  const rawProwlarr = searchParams.get("prowlarr");
  const prowlarrFilter: ProwlarrFilter =
    rawProwlarr === "linked" || rawProwlarr === "unlinked" ? rawProwlarr : "all";

  const rawSource = searchParams.get("source");
  const sourceFilter: SourceFilter =
    rawSource === "none" || isDataSource(rawSource) ? rawSource : "all";

  const rawHealth = searchParams.get("health");
  const healthFilter: HealthFilter = isTrackerHealth(rawHealth) ? rawHealth : "all";

  const VALID_SORTS: TableSortOption[] = [
    "buffer-desc",
    "buffer-asc",
    "ratio-desc",
    "ratio-asc",
    "velocity-desc",
    "velocity-asc",
    "upload-desc",
    "upload-asc",
    "download-desc",
    "download-asc",
    "seedsize-desc",
    "seedsize-asc",
    "seeding-desc",
    "seeding-asc",
    "bonus-desc",
    "bonus-asc",
    "name-asc",
    "name-desc",
    "sync-desc",
    "sync-asc",
    "health-desc",
    "health-asc",
  ];
  const rawSort = searchParams.get("sort") as TableSortOption | null;
  const sortOption: TableSortOption =
    rawSort && VALID_SORTS.includes(rawSort) ? rawSort : "buffer-desc";

  const updateSearchParam = useCallback(
    (updater: (params: URLSearchParams) => void) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          updater(next);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const handleSearchChange = useCallback(
    (query: string) => {
      updateSearchParam((next) => {
        if (query) next.set("q", query);
        else next.delete("q");
      });
    },
    [updateSearchParam]
  );

  const handleStatusFilterChange = useCallback(
    (status: StatusFilter) => {
      updateSearchParam((next) => {
        if (status !== "all") next.set("status", status);
        else next.delete("status");
      });
    },
    [updateSearchParam]
  );

  const handleProwlarrFilterChange = useCallback(
    (prowlarr: ProwlarrFilter) => {
      updateSearchParam((next) => {
        if (prowlarr !== "all") next.set("prowlarr", prowlarr);
        else next.delete("prowlarr");
      });
    },
    [updateSearchParam]
  );

  const handleSourceFilterChange = useCallback(
    (source: SourceFilter) => {
      updateSearchParam((next) => {
        if (source !== "all") next.set("source", source);
        else next.delete("source");
      });
    },
    [updateSearchParam]
  );

  const handleHealthFilterChange = useCallback(
    (health: HealthFilter) => {
      updateSearchParam((next) => {
        if (health !== "all") next.set("health", health);
        else next.delete("health");
      });
    },
    [updateSearchParam]
  );

  const handleSortChange = useCallback(
    (sort: TableSortOption) => {
      updateSearchParam((next) => {
        if (sort !== "buffer-desc") next.set("sort", sort);
        else next.delete("sort");
      });
    },
    [updateSearchParam]
  );

  const handleResetFilters = useCallback(() => {
    updateSearchParam((next) => {
      next.delete("q");
      next.delete("status");
      next.delete("prowlarr");
      next.delete("source");
      next.delete("health");
    });
  }, [updateSearchParam]);

  // Selection & Expansion State
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  // Action & Sync States
  const [syncingIds, setSyncingIds] = useState<Set<number>>(new Set());
  const [syncFeedbackMap, setSyncFeedbackMap] = useState<Map<number, string>>(
    new Map()
  );
  const { isSyncing: isBulkSyncing, results: bulkSyncResults, run: runBulkSync } = useBulkSync();
  // Batch sync shares the bulk endpoint, so track which button started a run.
  const [bulkSyncKind, setBulkSyncKind] = useState<"all" | "selected" | null>(null);
  const isSyncingAll = isBulkSyncing && bulkSyncKind === "all";
  const [syncAllFeedback, setSyncAllFeedback] = useState<{ message: string; details: string } | null>(null);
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
    (id: number) => {
      const tracker = trackersWithStats.find((t) => t.tracker.id === id)?.tracker;
      return tracker ? labelOf(tracker) : `Tracker #${id}`;
    },
    [trackersWithStats]
  );

  // Modals State
  const [editTarget, setEditTarget] = useState<{ tracker: Tracker; tab: TrackerEditTab } | null>(null);
  const [linkingProwlarrTracker, setLinkingProwlarrTracker] =
    useState<Tracker | null>(null);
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

  // Fetch Prowlarr indexer info for all trackers with credential guard
  const loadProwlarrInfo = useCallback(async (trackers: Tracker[]) => {
    if (trackers.length === 0) return;
    try {
      const creds = await getProwlarrCredentials();
      if (!creds || !creds.url) {
        // Prowlarr not configured, avoid firing N redundant requests
        return;
      }
    } catch {
      return;
    }

    const results = await Promise.allSettled(
      trackers.map(async (t) => {
        try {
          const indexers = await getTrackerIndexers(t.id);
          return {
            trackerId: t.id,
            count: indexers.length,
            anyActive: indexers.some((i) => i.enable),
            indexerIds: indexers.map((i) => i.id),
          };
        } catch {
          return {
            trackerId: t.id,
            count: 0,
            anyActive: false,
            indexerIds: [],
          };
        }
      })
    );

    const map = new Map<number, ProwlarrInfo>();
    results.forEach((r) => {
      if (r.status === "fulfilled") {
        map.set(r.value.trackerId, {
          count: r.value.count,
          anyActive: r.value.anyActive,
          indexerIds: r.value.indexerIds,
        });
      }
    });
    setProwlarrInfoMap(map);
  }, [setProwlarrInfoMap]);

  useEffect(() => {
    let ignore = false;
    if (trackersWithStats.length > 0) {
      Promise.resolve().then(() => {
        if (!ignore) {
          loadProwlarrInfo(trackersWithStats.map((d) => d.tracker));
        }
      });
    }
    return () => {
      ignore = true;
    };
  }, [trackersWithStats, loadProwlarrInfo]);


  const handleRangeChange = (newRange: QueryRange) => {
    if (newRange === range) return;
    setRange(newRange);
  };

  // Sync All: the server syncs every tracker and skips inactive ones itself.
  const handleSyncAll = async () => {
    if (isBulkSyncing) return;
    setBulkSyncKind("all");
    setSyncAllFeedback(null);
    const feedback = describeBulkSync(await runBulkSync(), trackerLabel);
    setBulkSyncKind(null);
    setSyncAllFeedback(feedback);
    later(() => setSyncAllFeedback(null), feedback.details ? 8000 : 3500);
    await refetch(true);
  };

  // Sync Individual Tracker: each enabled api/qui source, one after another.
  const handleSyncTracker = async (id: number) => {
    const target = trackersWithStats.find((t) => t.tracker.id === id);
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
    if (failures.length < results.length) await refetch(true);
  };

  // Toggle Tracker Active/Inactive
  const handleToggleActive = async (id: number, active: boolean) => {
    try {
      await updateTracker(id, { is_active: active });
      setTrackersWithStats((prev) =>
        (prev ?? []).map((item) =>
          item.tracker.id === id
            ? { ...item, tracker: { ...item.tracker, is_active: active } }
            : item
        )
      );
      addToast({
        type: "success",
        title: active ? "Tracker Activated" : "Tracker Paused",
        message: `Tracker is now ${active ? "active" : "paused"}.`,
      });
    } catch (err) {
      console.error(`Failed to toggle active for tracker ${id}`, err);
      addToast({
        type: "error",
        title: "Update Failed",
        message: "Failed to update tracker status.",
      });
    }
  };

  // Selection handlers
  const handleToggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Batch Operations
  const handleSyncSelected = async () => {
    if (isBulkSyncing || selectedIds.size === 0) return;
    setBulkSyncKind("selected");
    const summary = await runBulkSync([...selectedIds]);
    setBulkSyncKind(null);
    const { message, details } = describeBulkSync(summary, trackerLabel);
    addToast({
      type: summary && summary.failed === 0 && summary.completed ? "success" : "error",
      title: "Batch Sync",
      message: details ? `${message}. ${details.replace(/\n/g, "; ")}` : message,
    });
    await refetch(true);
  };

  const handleBatchStatus = async (active: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setIsUpdating(true);
    try {
      await Promise.all(ids.map((id) => updateTracker(id, { is_active: active })));
      setTrackersWithStats((prev) =>
        (prev ?? []).map((item) =>
          selectedIds.has(item.tracker.id)
            ? { ...item, tracker: { ...item.tracker, is_active: active } }
            : item
        )
      );
      addToast({
        type: "success",
        title: active ? "Trackers Enabled" : "Trackers Paused",
        message: `Updated status for ${ids.length} tracker(s).`,
      });
    } catch (err) {
      console.error("Batch status update failed", err);
      addToast({
        type: "error",
        title: "Batch Update Failed",
        message: "Failed to update some trackers.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleBatchToggleProwlarr = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setIsUpdating(true);
    try {
      await Promise.all(ids.map((id) => setTrackerIndexersActive(id, true)));
      await loadProwlarrInfo(trackersWithStats.map((t) => t.tracker));
      addToast({
        type: "success",
        title: "Prowlarr Batch Enabled",
        message: `Enabled Prowlarr indexers for ${ids.length} tracker(s).`,
      });
    } catch (err) {
      console.error("Batch prowlarr update failed", err);
      addToast({
        type: "error",
        title: "Prowlarr Update Failed",
        message: "Failed to toggle Prowlarr for some trackers.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTrackers || deletingTrackers.length === 0) return;
    setIsDeleting(true);

    try {
      const ids = deletingTrackers.map((t) => t.id);
      await Promise.all(ids.map((id) => deleteTracker(id)));

      // Remove from state
      setTrackersWithStats((prev) =>
        (prev ?? []).filter((t) => !ids.includes(t.tracker.id))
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

    // 3. Prowlarr Filter
    if (prowlarrFilter === "linked") {
      result = result.filter(
        ({ tracker }) => (prowlarrInfoMap.get(tracker.id)?.count ?? 0) > 0
      );
    } else if (prowlarrFilter === "unlinked") {
      result = result.filter(
        ({ tracker }) => (prowlarrInfoMap.get(tracker.id)?.count ?? 0) === 0
      );
    }

    // 4. Data Source Filter
    if (sourceFilter === "none") {
      result = result.filter(({ sources }) => sources.length === 0);
    } else if (sourceFilter !== "all") {
      result = result.filter(({ sources }) => sources.some((s) => s.source === sourceFilter));
    }

    // 5. Source Health Filter (paused trackers have no health, so never match)
    if (healthFilter !== "all") {
      result = result.filter(({ tracker, sources }) =>
        matchesHealth(tracker.is_active, sources, healthFilter)
      );
    }

    // 6. Sorting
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
        if (effA !== null) bufferValA = effA;
        if (effB !== null) bufferValB = effB;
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
        case "velocity-desc":
          return (statsB?.delta.upload ?? 0) - (statsA?.delta.upload ?? 0);
        case "velocity-asc":
          return (statsA?.delta.upload ?? 0) - (statsB?.delta.upload ?? 0);
        case "upload-desc":
          return (statsB?.current.upload ?? 0) - (statsA?.current.upload ?? 0);
        case "upload-asc":
          return (statsA?.current.upload ?? 0) - (statsB?.current.upload ?? 0);
        case "download-desc":
          return (statsB?.current.download ?? 0) - (statsA?.current.download ?? 0);
        case "download-asc":
          return (statsA?.current.download ?? 0) - (statsB?.current.download ?? 0);
        case "seedsize-desc":
          return (statsB?.current.seedsize ?? 0) - (statsA?.current.seedsize ?? 0);
        case "seedsize-asc":
          return (statsA?.current.seedsize ?? 0) - (statsB?.current.seedsize ?? 0);
        case "seeding-desc":
          return (statsB?.current.seeding ?? 0) - (statsA?.current.seeding ?? 0);
        case "seeding-asc":
          return (statsA?.current.seeding ?? 0) - (statsB?.current.seeding ?? 0);
        case "bonus-desc":
          return (
            (statsB?.current.bonus_points ?? 0) - (statsA?.current.bonus_points ?? 0)
          );
        case "bonus-asc":
          return (
            (statsA?.current.bonus_points ?? 0) - (statsB?.current.bonus_points ?? 0)
          );
        case "name-asc":
          return a.tracker.name.localeCompare(b.tracker.name);
        case "name-desc":
          return b.tracker.name.localeCompare(a.tracker.name);
        case "sync-desc": {
          const timeA = new Date(a.tracker.last_sync).getTime() || 0;
          const timeB = new Date(b.tracker.last_sync).getTime() || 0;
          return timeB - timeA;
        }
        case "sync-asc": {
          const timeA = new Date(a.tracker.last_sync).getTime() || 0;
          const timeB = new Date(b.tracker.last_sync).getTime() || 0;
          return timeA - timeB;
        }
        case "health-desc":
        case "health-asc": {
          const diff =
            healthSeverity(trackerHealth(b.tracker.is_active, b.sources)) -
            healthSeverity(trackerHealth(a.tracker.is_active, a.sources));
          return sortOption === "health-desc" ? diff : -diff;
        }
        default:
          return 0;
      }
    });

    return result;
  }, [
    trackersWithStats,
    searchQuery,
    statusFilter,
    prowlarrFilter,
    sourceFilter,
    healthFilter,
    sortOption,
    prowlarrInfoMap,
    settings.combineBonusAndBuffer,
  ]);

  const handleToggleSelectAll = () => {
    if (
      trackersWithStats.length > 0 &&
      trackersWithStats.every(({ tracker }) => selectedIds.has(tracker.id))
    ) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAndSortedTrackers.map((t) => t.tracker.id)));
    }
  };

  // KPI Calculations
  const activeCount = trackersWithStats.filter((t) => t.tracker.is_active).length;
  const pausedCount = trackersWithStats.length - activeCount;
  const prowlarrLinkedCount = Array.from(prowlarrInfoMap.values()).filter(
    (info) => info.count > 0
  ).length;

  const totalBuffer = useMemo(() => {
    let buf = 0;
    for (const { stats } of trackersWithStats) {
      if (stats) {
        buf += (stats.current.upload ?? 0) - (stats.current.download ?? 0);
      }
    }
    return buf;
  }, [trackersWithStats]);

  const totalSeeding = useMemo(() => {
    let seed = 0;
    for (const { stats } of trackersWithStats) {
      if (stats) {
        seed += stats.current.seeding ?? 0;
      }
    }
    return seed;
  }, [trackersWithStats]);

  if (isLoading && trackersWithStats.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <TrackersSkeleton />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header & KPI Summary Ribbon */}
      <TrackersHeader
        totalCount={trackersWithStats.length}
        activeCount={activeCount}
        pausedCount={pausedCount}
        prowlarrLinkedCount={prowlarrLinkedCount}
        totalBuffer={totalBuffer}
        totalSeeding={totalSeeding}
        range={range}
        onRangeChange={handleRangeChange}
        isSyncingAll={isSyncingAll}
        syncProgress={isSyncingAll ? bulkSyncResults.length : 0}
        syncFeedback={syncAllFeedback?.message ?? null}
        syncFeedbackDetails={syncAllFeedback?.details}
        onSyncAll={handleSyncAll}
        onAddTracker={() => navigate("/trackers/new")}
      />

      {/* Filter and Sort Toolbar */}
      <TrackersToolbar
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        statusFilter={statusFilter}
        onStatusFilterChange={handleStatusFilterChange}
        prowlarrFilter={prowlarrFilter}
        onProwlarrFilterChange={handleProwlarrFilterChange}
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
      <div
        className={`transition-opacity duration-150 ${
          isUpdating ? "opacity-75" : "opacity-100"
        }`}
      >
        <TrackersTable
          trackersWithStats={filteredAndSortedTrackers}
          visibleColumns={visibleColumns}
          selectedIds={selectedIds}
          expandedIds={expandedIds}
          syncingIds={syncingIds}
          syncFeedbackMap={syncFeedbackMap}
          sortOption={sortOption}
          onSortChange={handleSortChange}
          onToggleSelectAll={handleToggleSelectAll}
          onToggleSelect={handleToggleSelect}
          onToggleExpand={handleToggleExpand}
          onToggleActive={handleToggleActive}
          onSyncTracker={handleSyncTracker}
          onEditTracker={(t) => setEditTarget({ tracker: t, tab: "details" })}
          onEditCredentials={(t) => setEditTarget({ tracker: t, tab: "credentials" })}
          onLinkProwlarr={(t) => setLinkingProwlarrTracker(t)}
          onDeleteTracker={(t) => setDeletingTrackers([t])}
          onToast={addToast}
          onResetFilters={handleResetFilters}
          onAddTracker={() => navigate("/trackers/new")}
          totalTrackersCount={trackersWithStats.length}
        />
      </div>

      {/* Batch Operations Action Bar */}
      <TrackersBatchBar
        selectedCount={selectedIds.size}
        isSyncing={isBulkSyncing && bulkSyncKind === "selected"}
        isUpdating={isUpdating || isBulkSyncing}
        onSyncSelected={handleSyncSelected}
        onEnableSelected={() => handleBatchStatus(true)}
        onPauseSelected={() => handleBatchStatus(false)}
        onToggleProwlarrSelected={handleBatchToggleProwlarr}
        onDeleteSelected={() => {
          const selectedTrackers = trackersWithStats
            .filter((t) => selectedIds.has(t.tracker.id))
            .map((t) => t.tracker);
          setDeletingTrackers(selectedTrackers);
        }}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {/* Modals */}
      <TrackerEditDrawer
        tracker={editTarget?.tracker ?? null}
        initialTab={editTarget?.tab}
        onClose={() => setEditTarget(null)}
        onSaved={() => refetch(true)}
      />

      <LinkIndexersDrawer
        isOpen={linkingProwlarrTracker !== null}
        trackerName={linkingProwlarrTracker?.name}
        trackerUrl={linkingProwlarrTracker?.url}
        alreadyLinkedIds={
          linkingProwlarrTracker ? prowlarrInfoMap.get(linkingProwlarrTracker.id)?.indexerIds ?? [] : []
        }
        onClose={() => setLinkingProwlarrTracker(null)}
        onSave={async (ids) => {
          if (!linkingProwlarrTracker) return;
          await saveTrackerIndexers(linkingProwlarrTracker.id, ids);
          setLinkingProwlarrTracker(null);
          addToast({
            type: "success",
            title: "Indexers Linked",
            message: `Updated linked indexers for ${linkingProwlarrTracker.name}.`,
          });
          await loadProwlarrInfo(trackersWithStats.map((t) => t.tracker));
        }}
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
    </div>
  );
}
