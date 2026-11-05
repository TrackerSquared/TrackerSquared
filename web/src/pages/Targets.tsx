import { useState, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { TargetProgression, TrackerWithStats } from "../types/tracker";
import { getAllTargets, deleteTargetById, clearCompletedTargets } from "../api/progression";
import { getTrackersWithStats, trackersWithStatsKey } from "../api/tracker";
import { useQuery } from "../hooks/useQuery";
import { useSettings } from "../context/SettingsContext";
import { useToast } from "../context/ToastContext";
import { TargetRow } from "../components/targets/TargetRow";
import { AddTargetDrawer } from "../components/targets/AddTargetDrawer";
import { TrackerSelect } from "../components/common/TrackerSelect";
import { CustomSelect } from "../components/common/CustomSelect";
import {
  computeTargetProgress,
  formatTargetTitle,
  type ComputedTargetProgress,
} from "../utils/targetEvaluation";
import { trackerLabel } from "../utils/trackers";
import { RefreshButton } from "../components/common/RefreshButton";

type StatusTab = "active" | "completed";
type SortOption = "progress_desc" | "progress_asc" | "tracker_asc" | "date_desc";

export function Targets() {
  const { settings } = useSettings();

  const {
    data: targets = [],
    isLoading: isTargetsLoading,
    isUpdating: isTargetsUpdating,
    error: targetsError,
    refetch: refetchTargets,
    setData: setTargets,
  } = useQuery<TargetProgression[]>(
    "all_targets",
    () => getAllTargets(),
    { staleTimeMs: 180_000 }
  );

  const {
    data: trackersWithStats = [],
    isLoading: isTrackersLoading,
    isUpdating: isTrackersUpdating,
    error: trackersError,
    refetch: refetchTrackers,
  } = useQuery<TrackerWithStats[]>(
    trackersWithStatsKey({ range: "1M" }),
    () => getTrackersWithStats({ range: "1M" }),
    { staleTimeMs: 180_000 }
  );

  const isLoading = isTargetsLoading || isTrackersLoading;
  const [errorOverride, setErrorOverride] = useState<string | null>(null);
  const error = errorOverride || (targetsError || trackersError ? "Could not load targets. Please try again." : null);

  // Status Tab & Filters derived from URL search params (persists through detail view navigation and browser back/forward)
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get("tab");
  const statusTab: StatusTab = tabParam === "completed" ? "completed" : "active";

  const searchQuery = searchParams.get("q") ?? "";
  // ?target=<id> opens that target, e.g. from the dashboard.
  const focusedTargetId = Number(searchParams.get("target")) || null;

  const trackerParam = searchParams.get("tracker");
  const selectedTrackerFilter = trackerParam || "all";

  const typeParam = searchParams.get("type");
  const VALID_TYPES = ["all", "user_group", "milestone", "unlock"];
  const selectedTypeFilter = typeParam && VALID_TYPES.includes(typeParam) ? typeParam : "all";

  const sortParam = searchParams.get("sort") as SortOption | null;
  const VALID_SORTS: SortOption[] = [
    "progress_desc",
    "progress_asc",
    "tracker_asc",
    "date_desc",
  ];
  const sortBy: SortOption =
    sortParam && VALID_SORTS.includes(sortParam) ? sortParam : "progress_desc";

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

  const handleStatusTabChange = useCallback(
    (tab: StatusTab) => {
      updateSearchParam((next) => {
        if (tab === "completed") {
          next.set("tab", "completed");
        } else {
          next.delete("tab");
        }
      });
    },
    [updateSearchParam]
  );

  const handleSearchChange = useCallback(
    (query: string) => {
      updateSearchParam((next) => {
        if (query) {
          next.set("q", query);
        } else {
          next.delete("q");
        }
      });
    },
    [updateSearchParam]
  );

  const handleTrackerFilterChange = useCallback(
    (tracker: string) => {
      updateSearchParam((next) => {
        if (tracker !== "all") {
          next.set("tracker", tracker);
        } else {
          next.delete("tracker");
        }
      });
    },
    [updateSearchParam]
  );

  const handleTypeFilterChange = useCallback(
    (type: string) => {
      updateSearchParam((next) => {
        if (type !== "all") {
          next.set("type", type);
        } else {
          next.delete("type");
        }
      });
    },
    [updateSearchParam]
  );

  const handleSortChange = useCallback(
    (sort: SortOption) => {
      updateSearchParam((next) => {
        if (sort !== "progress_desc") {
          next.set("sort", sort);
        } else {
          next.delete("sort");
        }
      });
    },
    [updateSearchParam]
  );

  const toast = useToast();

  // Deletion tracking
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [isClearingCompleted, setIsClearingCompleted] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Add Target Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Initial Data Fetch / Refresh
  const loadData = useCallback(async (forceRefresh = false) => {
    setErrorOverride(null);
    try {
      await Promise.all([
        refetchTargets(forceRefresh),
        refetchTrackers(forceRefresh),
      ]);
    } catch {
      setErrorOverride("Could not load targets. Please try again.");
    }
  }, [refetchTargets, refetchTrackers]);

  // Lookup tracker and stats by ID
  const trackersMap = useMemo(() => {
    const map = new Map<number, TrackerWithStats>();
    for (const tws of trackersWithStats) {
      map.set(tws.tracker.id, tws);
    }
    return map;
  }, [trackersWithStats]);

  const rawTrackersList = useMemo(() => {
    return trackersWithStats.map((tws) => tws.tracker);
  }, [trackersWithStats]);

  // Precompute progress for all targets
  const targetProgressMap = useMemo(() => {
    const map = new Map<number, ComputedTargetProgress>();
    for (const t of targets) {
      const tws = trackersMap.get(t.tracker_id);
      map.set(t.id, computeTargetProgress(t, tws?.tracker, tws?.stats, settings.unitSystem));
    }
    return map;
  }, [targets, trackersMap, settings.unitSystem]);

  // Handle single target deletion
  const handleDeleteTarget = async (targetId: number, trackerId: number) => {
    setDeletingId(targetId);
    try {
      await deleteTargetById(targetId, trackerId);
      setTargets((prev) => (prev ?? []).filter((t) => t.id !== targetId));
    } catch (err) {
      console.error("Failed to delete target", err);
      toast.error(`Couldn't delete target: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDeletingId(null);
    }
  };

  // Handle clear all completed targets
  const handleClearCompleted = async () => {
    const completedIds = targets.filter((t) => t.is_completed).map((t) => t.id);
    if (completedIds.length === 0) return;

    setIsClearingCompleted(true);
    try {
      await clearCompletedTargets(completedIds);
      setTargets((prev) => (prev ?? []).filter((t) => !t.is_completed));
    } catch (err) {
      console.error("Failed to clear completed targets", err);
      toast.error(`Couldn't clear completed targets: ${err instanceof Error ? err.message : String(err)}`);
      // Some deletes may have gone through, so reload to show what's left.
      loadData(true);
    } finally {
      setShowClearConfirm(false);
      setIsClearingCompleted(false);
    }
  };

  const handleTargetCreated = () => {
    loadData(true);
  };

  // Active vs Completed counts
  const activeTargets = useMemo(() => targets.filter((t) => !t.is_completed), [targets]);
  const completedTargets = useMemo(() => targets.filter((t) => t.is_completed), [targets]);

  // KPI Calculations
  const averageActiveProgress = useMemo(() => {
    if (activeTargets.length === 0) return 0;
    let sum = 0;
    for (const t of activeTargets) {
      sum += targetProgressMap.get(t.id)?.progressPct ?? 0;
    }
    return Math.round(sum / activeTargets.length);
  }, [activeTargets, targetProgressMap]);

  // Closest Target / Next Up (earliest ETA or highest progress)
  const closestGoal = useMemo(() => {
    if (activeTargets.length === 0) return null;
    const sorted = [...activeTargets].sort((a, b) => {
      const progA = targetProgressMap.get(a.id);
      const progB = targetProgressMap.get(b.id);
      const etaA = progA?.etaDays != null && progA.etaDays > 0 ? progA.etaDays : null;
      const etaB = progB?.etaDays != null && progB.etaDays > 0 ? progB.etaDays : null;

      if (etaA != null && etaB != null) {
        return etaA - etaB;
      }
      if (etaA != null && etaB == null) return -1;
      if (etaA == null && etaB != null) return 1;

      // Fallback to highest progress percentage
      const pctA = progA?.progressPct ?? 0;
      const pctB = progB?.progressPct ?? 0;
      return pctB - pctA;
    });
    return sorted[0] || null;
  }, [activeTargets, targetProgressMap]);

  // Filtered & Sorted targets for current tab
  const displayedTargets = useMemo(() => {
    const currentList = statusTab === "active" ? activeTargets : completedTargets;

    return currentList
      .filter((t) => {
        // Search filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const trk = trackersMap.get(t.tracker_id)?.tracker;
          const matchTarget = t.target_ref.toLowerCase().includes(q);
          const matchTracker = trk?.name.toLowerCase().includes(q) || (trk ? trackerLabel(trk).toLowerCase().includes(q) : false);
          if (!matchTarget && !matchTracker) return false;
        }

        // Tracker filter
        if (selectedTrackerFilter !== "all") {
          if (String(t.tracker_id) !== selectedTrackerFilter) return false;
        }

        // Target type filter
        if (selectedTypeFilter !== "all") {
          if (t.target_type !== selectedTypeFilter) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const trkA = trackersMap.get(a.tracker_id)?.tracker?.name || "";
        const trkB = trackersMap.get(b.tracker_id)?.tracker?.name || "";

        switch (sortBy) {
          case "progress_desc": {
            const progA = targetProgressMap.get(a.id)?.progressPct ?? 0;
            const progB = targetProgressMap.get(b.id)?.progressPct ?? 0;
            if (progB !== progA) return progB - progA;
            return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          }
          case "progress_asc": {
            const progA = targetProgressMap.get(a.id)?.progressPct ?? 0;
            const progB = targetProgressMap.get(b.id)?.progressPct ?? 0;
            if (progA !== progB) return progA - progB;
            return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          }
          case "tracker_asc":
            return trkA.localeCompare(trkB);
          case "date_desc":
            return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
          default:
            return 0;
        }
      });
  }, [
    statusTab,
    activeTargets,
    completedTargets,
    searchQuery,
    selectedTrackerFilter,
    selectedTypeFilter,
    sortBy,
    trackersMap,
    targetProgressMap,
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Targets
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track user group promotions, milestones, and unlock perks across your entire tracker fleet
          </p>
        </div>

        {/* Header Action: Refresh & Add Target */}
        <div className="flex items-center gap-2">
          <RefreshButton
            onClick={() => loadData(true)}
            busy={isTargetsUpdating || isTrackersUpdating}
            what="targets"
          />
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            <span>Add Target</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Active Targets */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Active Targets
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-slate-100">
            {activeTargets.length}
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
            {activeTargets.length === 1 ? "1 in progress" : `${activeTargets.length} in progress`}
          </p>
        </div>

        {/* Card 2: Completed Targets */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Completed
          </span>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {completedTargets.length}
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
            Goals achieved
          </p>
        </div>

        {/* Card 3: Average Progress */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Average Progress
          </span>
          <div className="text-2xl font-black text-slate-900 dark:text-slate-100">
            {averageActiveProgress}%
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
            across {activeTargets.length} active goals
          </p>
        </div>

        {/* Card 4: Closest Target */}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Next Up
          </span>
          <div className="text-base font-black text-slate-900 dark:text-slate-100 truncate mt-1">
            {closestGoal
              ? formatTargetTitle(closestGoal, trackersMap.get(closestGoal.tracker_id)?.tracker)
              : "—"}
          </div>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
            {closestGoal ? (
              <>
                <span>{trackersMap.get(closestGoal.tracker_id)?.tracker.name || "Tracker"}</span>
                <span className="mx-1">·</span>
                {targetProgressMap.get(closestGoal.id)?.etaText ? (
                  targetProgressMap.get(closestGoal.id)?.forecastType === "waiting" ? (
                    <span className="text-blue-600 dark:text-blue-400 font-bold">
                      Waiting: {targetProgressMap.get(closestGoal.id)?.etaText}
                    </span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 font-bold">
                      Est: {targetProgressMap.get(closestGoal.id)?.etaText}
                    </span>
                  )
                ) : (
                  <span>{targetProgressMap.get(closestGoal.id)?.progressPct ?? 0}% complete</span>
                )}
              </>
            ) : (
              "No active goals"
            )}
          </p>
        </div>
      </div>

      {/* Main Section Controls: Status Tabs & Filter Toolbar */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          {/* Status Tab Toggle: Active vs Completed */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 w-fit">
            <button
              type="button"
              onClick={() => handleStatusTabChange("active")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusTab === "active"
                  ? "bg-white dark:bg-slate-700 text-blue-700 dark:text-blue-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>Active Goals</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusTab === "active" ? "bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300" : "bg-slate-200 dark:bg-slate-700"
              }`}>
                {activeTargets.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleStatusTabChange("completed")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusTab === "completed"
                  ? "bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              <span>Completed</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                statusTab === "completed" ? "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300" : "bg-slate-200 dark:bg-slate-700"
              }`}>
                {completedTargets.length}
              </span>
            </button>
          </div>

          {/* If on Completed Tab and items exist: Clear Completed Button */}
          {statusTab === "completed" && completedTargets.length > 0 && (
            <div>
              {showClearConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-600 dark:text-rose-400 font-bold">
                    Clear all {completedTargets.length} completed targets?
                  </span>
                  <button
                    type="button"
                    onClick={handleClearCompleted}
                    disabled={isClearingCompleted}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer"
                  >
                    {isClearingCompleted ? "Clearing..." : "Yes, Clear"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowClearConfirm(false)}
                    className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowClearConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 text-xs font-semibold text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                  </svg>
                  <span>Clear Completed</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Filter Toolbar: Search, Tracker, Type, Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Search Input */}
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Search targets or trackers..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs"
            />
            <svg
              className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
            </svg>
          </div>

          {/* Tracker Filter */}
          <div>
            <TrackerSelect
              value={selectedTrackerFilter}
              onChange={handleTrackerFilterChange}
              items={rawTrackersList.map((trk) => ({ value: trk.id, name: trk.name, slug: trk.slug, label: trk.definition?.abbr }))}
              allOption={{ value: "all", label: `All Trackers (${rawTrackersList.length})` }}
              highlighted={selectedTrackerFilter !== "all"}
              size="toolbar"
              className="w-full"
            />
          </div>

          {/* Target Type Filter */}
          <div>
            <CustomSelect
              value={selectedTypeFilter}
              onChange={handleTypeFilterChange}
              options={[
                { value: "all", label: "All Goal Types" },
                { value: "user_group", label: "User Groups" },
                { value: "milestone", label: "Milestones" },
                { value: "unlock", label: "Perk Unlocks" },
              ]}
              highlighted={selectedTypeFilter !== "all"}
              size="toolbar"
              className="w-full"
            />
          </div>

          {/* Sort Dropdown */}
          <div>
            <CustomSelect<SortOption>
              value={sortBy}
              onChange={handleSortChange}
              prefix="Sort:"
              options={[
                { value: "progress_desc", label: "Highest Progress" },
                { value: "progress_asc", label: "Lowest Progress" },
                { value: "tracker_asc", label: "Tracker Name (A-Z)" },
                { value: "date_desc", label: "Newest Added" },
              ]}
              size="toolbar"
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* Target Cards Grid / Content Area */}
      {isLoading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-5 flex items-center justify-between gap-4 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
                <div className="space-y-1.5">
                  <div className="h-3 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                  <div className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                </div>
              </div>
              <div className="hidden sm:flex gap-1.5">
                <div className="h-5 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-5 w-16 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
              <div className="h-3 w-24 bg-slate-200 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-8 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-center space-y-3">
          <p className="text-sm font-bold text-rose-700 dark:text-rose-300">{error}</p>
          <button
            type="button"
            onClick={() => loadData(true)}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : displayedTargets.length === 0 ? (
        /* Empty State */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          </div>
          <div className="max-w-sm mx-auto space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {statusTab === "active" ? "No Active Targets Found" : "No Completed Targets Yet"}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {statusTab === "active"
                ? "Set a target rank promotion, milestone, or unlock perk from any tracker to follow your progress."
                : "When you satisfy the qualifications for an active target, it will appear here."}
            </p>
          </div>
          {statusTab === "active" && (
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
              </svg>
              <span>Set Your First Target</span>
            </button>
          )}
        </div>
      ) : (
        /* Target Rows Stack */
        <div className="space-y-2.5">
          {displayedTargets.map((target) => {
            const tws = trackersMap.get(target.tracker_id);
            return (
              <TargetRow
                key={target.id}
                target={target}
                tracker={tws?.tracker}
                trackerStats={tws?.stats}
                unitSystem={settings.unitSystem}
                onDelete={handleDeleteTarget}
                isDeleting={deletingId === target.id}
                focused={target.id === focusedTargetId}
              />
            );
          })}
        </div>
      )}

      <AddTargetDrawer
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        trackers={rawTrackersList}
        existingTargets={targets}
        onTargetCreated={handleTargetCreated}
      />
    </div>
  );
}
