import { queries } from "../api/queries";
import { useState, useMemo, useCallback } from "react";
import type { TargetProgression, TrackerWithStats } from "../types/tracker";
import { deleteTargetById, clearCompletedTargets } from "../api/progression";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
import { useUrlState } from "../hooks/useUrlState";
import { intParam, oneOfParam, storageKey, stringParam } from "../utils/viewState";
import { Button } from "../components/ui/Button";
import { PlusIcon, SearchIcon, TrashIcon } from "../components/ui/icons";
import { ErrorBanner } from "../components/ui/ErrorBanner";
import { Card } from "../components/ui/Card";
import { inputClass } from "../components/ui/formStyles";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell";

type StatusTab = "active" | "completed";
type SortOption = "progress_desc" | "progress_asc" | "tracker_asc" | "date_desc";
type TypeFilter = "all" | "user_group" | "milestone" | "unlock";

const TAB_PARAM = oneOfParam<StatusTab>(["active", "completed"]);
const TYPE_PARAM = oneOfParam<TypeFilter>(["all", "user_group", "milestone", "unlock"]);
const SORT_PARAM = oneOfParam<SortOption>(["progress_desc", "progress_asc", "tracker_asc", "date_desc"]);
const TARGET_PARAM = intParam({ min: 1 });
const SORT_KEY = storageKey("targets", "sort");

export function Targets() {
  const { settings } = useSettings();

  const {
    data: targets = [],
    isLoading: isTargetsLoading,
    isRefetching: isTargetsUpdating,
    error: targetsError,
    refetch: refetchTargets,
  } = useQuery(queries.targets.list());
  const queryClient = useQueryClient();
  const setTargets = useCallback(
    (update: (prev: TargetProgression[] | undefined) => TargetProgression[]) =>
      queryClient.setQueryData(queries.targets.list().queryKey, update),
    [queryClient]
  );

  const {
    data: trackersWithStats = [],
    isLoading: isTrackersLoading,
    isRefetching: isTrackersUpdating,
    error: trackersError,
    refetch: refetchTrackers,
  } = useQuery(queries.trackers.withStats({ range: "1M" }));

  const isLoading = isTargetsLoading || isTrackersLoading;
  const [errorOverride, setErrorOverride] = useState<string | null>(null);
  const error = errorOverride || (targetsError || trackersError ? "Could not load targets. Please try again." : null);

  // Tab, search, filters and sort live in the URL, so they survive opening a
  // target's tracker and coming back, and a link shows the same list.
  const [statusTab, setStatusTab] = useUrlState("tab", TAB_PARAM, "active", { history: "push" });
  const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
  // ?target=<id> opens that target, e.g. from the dashboard.
  const [focusedTarget] = useUrlState("target", TARGET_PARAM, 0);
  const focusedTargetId = focusedTarget || null;
  const [selectedTrackerFilter, setTrackerFilter] = useUrlState("tracker", stringParam, "all");
  const [selectedTypeFilter, setTypeFilter] = useUrlState("type", TYPE_PARAM, "all");
  const [sortBy, setSortBy] = useUrlState("sort", SORT_PARAM, "progress_desc", { remember: SORT_KEY });

  const handleStatusTabChange = useCallback((tab: StatusTab) => setStatusTab(tab), [setStatusTab]);
  const handleSearchChange = useCallback((query: string) => setSearchQuery(query), [setSearchQuery]);
  const handleTrackerFilterChange = useCallback((tracker: string) => setTrackerFilter(tracker), [setTrackerFilter]);
  const handleTypeFilterChange = useCallback(
    (type: string) => {
      const parsed = TYPE_PARAM.parse(type);
      if (parsed) setTypeFilter(parsed);
    },
    [setTypeFilter]
  );
  const handleSortChange = useCallback((sort: SortOption) => setSortBy(sort), [setSortBy]);

  const toast = useToast();

  // Deletion tracking
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [isClearingCompleted, setIsClearingCompleted] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Add Target Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Initial Data Fetch / Refresh
  const loadData = useCallback(async () => {
    setErrorOverride(null);
    try {
      await Promise.all([refetchTargets(), refetchTrackers()]);
    } catch {
      setErrorOverride("Could not load targets. Please try again.");
    }
  }, [refetchTargets, refetchTrackers]);

  // Lookup tracker and stats by slug
  const trackersMap = useMemo(() => {
    const map = new Map<string, TrackerWithStats>();
    for (const tws of trackersWithStats) {
      map.set(tws.tracker.slug, tws);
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
      const tws = trackersMap.get(t.tracker_slug);
      map.set(t.id, computeTargetProgress(t, tws?.tracker, tws?.stats, settings.unitSystem, tws?.custom_metrics));
    }
    return map;
  }, [targets, trackersMap, settings.unitSystem]);

  // Handle single target deletion
  const handleDeleteTarget = async (targetId: number, trackerSlug: string) => {
    setDeletingId(targetId);
    try {
      await deleteTargetById(targetId, trackerSlug);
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
      loadData();
    } finally {
      setShowClearConfirm(false);
      setIsClearingCompleted(false);
    }
  };

  const handleTargetCreated = () => {
    loadData();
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
          const trk = trackersMap.get(t.tracker_slug)?.tracker;
          const matchTarget = t.target_ref.toLowerCase().includes(q);
          const matchTracker = trk?.name.toLowerCase().includes(q) || (trk ? trackerLabel(trk).toLowerCase().includes(q) : false);
          if (!matchTarget && !matchTracker) return false;
        }

        // Tracker filter
        if (selectedTrackerFilter !== "all") {
          if (String(t.tracker_slug) !== selectedTrackerFilter) return false;
        }

        // Target type filter
        if (selectedTypeFilter !== "all") {
          if (t.target_type !== selectedTypeFilter) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const trkA = trackersMap.get(a.tracker_slug)?.tracker?.name || "";
        const trkB = trackersMap.get(b.tracker_slug)?.tracker?.name || "";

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
    <PageShell>
      <PageHeader
        back
        title="Targets"
        subtitle="Track user group promotions, milestones, and unlock perks across your entire tracker fleet"
        actions={
          <>
            <RefreshButton
              onClick={() => loadData()}
              busy={isTargetsUpdating || isTrackersUpdating}
              what="targets"
            />
            <Button
              variant="primary"
              icon={<PlusIcon />}
              onClick={() => setIsAddModalOpen(true)}
            >
              Add Target
            </Button>
          </>
        }
      />

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Active Targets */}
        <Card className="p-4 space-y-1">
          <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
            Active Targets
          </span>
          <div className="text-2xl font-black text-fg">
            {activeTargets.length}
          </div>
          <p className="text-2xs text-fg-subtle truncate">
            {activeTargets.length === 1 ? "1 in progress" : `${activeTargets.length} in progress`}
          </p>
        </Card>

        {/* Card 2: Completed Targets */}
        <Card className="p-4 space-y-1">
          <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
            Completed
          </span>
          <div className="text-2xl font-black text-success-fg">
            {completedTargets.length}
          </div>
          <p className="text-2xs text-fg-subtle truncate">
            Goals achieved
          </p>
        </Card>

        {/* Card 3: Average Progress */}
        <Card className="p-4 space-y-1">
          <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
            Average Progress
          </span>
          <div className="text-2xl font-black text-fg">
            {averageActiveProgress}%
          </div>
          <p className="text-2xs text-fg-subtle truncate">
            across {activeTargets.length} active goals
          </p>
        </Card>

        {/* Card 4: Closest Target */}
        <Card className="p-4 space-y-1">
          <span className="text-2xs font-bold uppercase tracking-wider text-fg-subtle">
            Next Up
          </span>
          <div className="text-base font-black text-fg truncate mt-1">
            {closestGoal
              ? formatTargetTitle(closestGoal, trackersMap.get(closestGoal.tracker_slug)?.tracker)
              : "—"}
          </div>
          <p className="text-2xs text-fg-subtle truncate">
            {closestGoal ? (
              <>
                <span>{trackersMap.get(closestGoal.tracker_slug)?.tracker.name || "Tracker"}</span>
                <span className="mx-1">·</span>
                {targetProgressMap.get(closestGoal.id)?.etaText ? (
                  targetProgressMap.get(closestGoal.id)?.forecastType === "waiting" ? (
                    <span className="text-accent-fg font-bold">
                      Waiting: {targetProgressMap.get(closestGoal.id)?.etaText}
                    </span>
                  ) : (
                    <span className="text-warning-fg font-bold">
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
        </Card>
      </div>

      {/* Main Section Controls: Status Tabs & Filter Toolbar */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-line">
          {/* Status Tab Toggle: Active vs Completed */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-muted border border-line-strong w-fit">
            <button
              type="button"
              onClick={() => handleStatusTabChange("active")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusTab === "active"
                  ? "bg-raised text-accent-strong shadow-xs"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <span>Active Goals</span>
              <span className={`text-3xs px-1.5 py-0.2 rounded-full ${
                statusTab === "active" ? "bg-accent-soft text-accent-strong" : "bg-track"
              }`}>
                {activeTargets.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleStatusTabChange("completed")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                statusTab === "completed"
                  ? "bg-raised text-success-strong shadow-xs"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <span>Completed</span>
              <span className={`text-3xs px-1.5 py-0.2 rounded-full ${
                statusTab === "completed" ? "bg-success-soft text-success-strong" : "bg-track"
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
                  <span className="text-xs text-danger-fg font-bold">
                    Clear all {completedTargets.length} completed targets?
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    busy={isClearingCompleted}
                    onClick={handleClearCompleted}
                    disabled={isClearingCompleted}
                  >
                    Yes, Clear
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowClearConfirm(false)}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  size="sm"
                  icon={<TrashIcon />}
                  onClick={() => setShowClearConfirm(true)}
                >
                  Clear Completed
                </Button>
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
              className={`${inputClass("md")} w-full pl-9 font-semibold`}
            />
            <SearchIcon className="w-4 h-4 text-fg-subtle absolute left-3 top-2.5" />
          </div>

          {/* Tracker Filter */}
          <div>
            <TrackerSelect
              value={selectedTrackerFilter}
              onChange={handleTrackerFilterChange}
              items={rawTrackersList.map((trk) => ({ value: trk.slug, name: trk.name, slug: trk.slug, label: trk.definition?.abbr }))}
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
            <Card
              key={i}
              className="h-16 px-5 flex items-center justify-between gap-4 animate-skeleton"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-track" />
                <div className="space-y-1.5">
                  <div className="h-3 w-28 bg-track rounded" />
                  <div className="h-2.5 w-16 bg-track rounded" />
                </div>
              </div>
              <div className="hidden sm:flex gap-1.5">
                <div className="h-5 w-16 bg-track rounded" />
                <div className="h-5 w-16 bg-track rounded" />
              </div>
              <div className="h-3 w-24 bg-track rounded" />
            </Card>
          ))}
        </div>
      ) : error ? (
        <ErrorBanner message={error} onAction={() => loadData()} />
      ) : displayedTargets.length === 0 ? (
        /* Empty State */
        <Card className="p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-accent-soft border border-accent-line flex items-center justify-center mx-auto text-accent-fg">
            <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          </div>
          <div className="max-w-sm mx-auto space-y-1">
            <h3 className="text-base font-bold text-fg">
              {statusTab === "active" ? "No Active Targets Found" : "No Completed Targets Yet"}
            </h3>
            <p className="text-xs text-fg-muted">
              {statusTab === "active"
                ? "Set a target rank promotion, milestone, or unlock perk from any tracker to follow your progress."
                : "When you satisfy the qualifications for an active target, it will appear here."}
            </p>
          </div>
          {statusTab === "active" && (
            <Button
              variant="primary"
              icon={<PlusIcon />}
              onClick={() => setIsAddModalOpen(true)}
            >
              Set Your First Target
            </Button>
          )}
        </Card>
      ) : (
        /* Target Rows Stack */
        <div className="space-y-2.5">
          {displayedTargets.map((target) => {
            const tws = trackersMap.get(target.tracker_slug);
            return (
              <TargetRow
                key={target.id}
                target={target}
                tracker={tws?.tracker}
                trackerStats={tws?.stats}
                customMetrics={tws?.custom_metrics}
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
    </PageShell>
  );
}
