import { useState, useEffect, useMemo, useCallback, type FC } from "react";
import { useUrlState } from "../../../hooks/useUrlState";
import { intParam, oneOfParam } from "../../../utils/viewState";
import { motion } from "motion/react";
import type { TrackerWithStats, GroupEvent, TargetProgression } from "../../../types/tracker";
import type {
  TimelineEvent,
  TimelineEventType,
  TimelineCategoryFilter,
} from "../../../types/analytics";
import { getAllGroupEvents, getAllTargets, deleteGroupEvent } from "../../../api/progression";
import { getTrackerColor } from "../../../utils/theme";
import { HorizontalTimelineCanvas } from "./HorizontalTimelineCanvas";
import { TimelineFilterBar } from "./TimelineFilterBar";
import { GroupEventHistoryDrawer } from "./GroupEventHistoryDrawer";
import { springTransition } from "./timelineVariants";
import queryCache from "../../../utils/cache";
import { trackerLabel } from "../../../utils/trackers";

interface ProgressionTimelineTabProps {
  trackersWithStats: TrackerWithStats[];
}

const TRACKER_PARAM = intParam({ min: 1 });
const CATEGORY_PARAM = oneOfParam<TimelineCategoryFilter>(["all", "promotions", "demotions", "milestones", "joins"]);

export const ProgressionTimelineTab: FC<ProgressionTimelineTabProps> = ({
  trackersWithStats,
}) => {
  // Filters
  const [trackerParam, setTrackerParam] = useUrlState("tracker", TRACKER_PARAM, 0);
  const selectedTrackerId: number | "all" = trackerParam || "all";
  const setSelectedTrackerId = (id: number | "all") => setTrackerParam(id === "all" ? 0 : id);
  const [selectedCategory, setSelectedCategory] = useUrlState("category", CATEGORY_PARAM, "all");
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);

  // Raw fetched events
  const [groupEvents, setGroupEvents] = useState<GroupEvent[]>(() => {
    return queryCache.get<GroupEvent[]>("all_group_events:") || [];
  });
  const [targets, setTargets] = useState<TargetProgression[]>(() => {
    return queryCache.get<TargetProgression[]>("all_targets") || [];
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !queryCache.has("all_group_events:") || !queryCache.has("all_targets");
  });
  const [error, setError] = useState<string | null>(null);

  // Quick tracker map lookup
  const trackerMap = useMemo(() => {
    const map = new Map<number, { tracker: TrackerWithStats["tracker"]; index: number }>();
    trackersWithStats.forEach((tws, index) => {
      map.set(tws.tracker.id, { tracker: tws.tracker, index });
    });
    return map;
  }, [trackersWithStats]);

  const trackers = useMemo(
    () => trackersWithStats.map((tws) => tws.tracker),
    [trackersWithStats]
  );

  // Fetch group events and targets across full continuous history
  const loadTimelineData = useCallback(async (forceRefresh = true) => {
    if (!queryCache.has("all_group_events:") || !queryCache.has("all_targets") || forceRefresh) {
      if (!queryCache.has("all_group_events:") || !queryCache.has("all_targets")) {
        setIsLoading(true);
      }
    }
    setError(null);
    try {
      const [fetchedEvents, fetchedTargets] = await Promise.all([
        getAllGroupEvents(undefined, undefined, forceRefresh).catch((err) => {
          console.warn("Failed to fetch group events:", err);
          return [] as GroupEvent[];
        }),
        getAllTargets(forceRefresh).catch((err) => {
          console.warn("Failed to fetch targets:", err);
          return [] as TargetProgression[];
        }),
      ]);

      setGroupEvents(fetchedEvents);
      setTargets(fetchedTargets);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load timeline data";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    const fetchTimeline = async () => {
      try {
        const [fetchedEvents, fetchedTargets] = await Promise.all([
          getAllGroupEvents(undefined, undefined, false).catch((err) => {
            console.warn("Failed to fetch group events:", err);
            return [] as GroupEvent[];
          }),
          getAllTargets(false).catch((err) => {
            console.warn("Failed to fetch targets:", err);
            return [] as TargetProgression[];
          }),
        ]);
        if (!ignore) {
          setGroupEvents(fetchedEvents);
          setTargets(fetchedTargets);
        }
      } catch (err: unknown) {
        if (!ignore) {
          const msg = err instanceof Error ? err.message : "Failed to load timeline data";
          setError(msg);
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    };
    void fetchTimeline();
    return () => {
      ignore = true;
    };
  }, []);

  // Continuous timeline date boundary calculation:
  // Starts from earliest recorded event (with 1 month padding) to now (+ 1 month padding)
  const { startDate, endDate } = useMemo(() => {
    const timestamps: number[] = [];

    // Tracker join dates
    trackersWithStats.forEach(({ tracker }) => {
      if (tracker.join_date) {
        const t = new Date(tracker.join_date).getTime();
        if (!isNaN(t)) timestamps.push(t);
      }
    });

    // Group events (skip initial placement events)
    groupEvents.forEach((ge) => {
      if (ge.event_type === "initial") return;
      const t = new Date(ge.timestamp).getTime();
      if (!isNaN(t)) timestamps.push(t);
    });

    // Targets
    targets.forEach((tg) => {
      if (tg.is_completed && tg.achieved_at) {
        const t = new Date(tg.achieved_at).getTime();
        if (!isNaN(t)) timestamps.push(t);
      }
    });

    const now = new Date();
    if (timestamps.length === 0) {
      const start = new Date(now);
      start.setFullYear(start.getFullYear() - 1);
      const end = new Date(now);
      end.setDate(end.getDate() + 7);
      return { startDate: start, endDate: end };
    }

    const minTime = Math.min(...timestamps);
    const maxTime = Math.max(...timestamps, now.getTime());

    const start = new Date(minTime);
    start.setDate(1);
    start.setMonth(start.getMonth() - 1);
    start.setHours(0, 0, 0, 0);

    const end = new Date(maxTime);
    // Provide a small 7-day padding after today/latest event
    end.setDate(end.getDate() + 7);
    end.setHours(23, 59, 59, 999);

    // Ensure minimum span of 6 months for clear spacing
    const minSpanMs = 180 * 24 * 3600 * 1000;
    if (end.getTime() - start.getTime() < minSpanMs) {
      start.setTime(end.getTime() - minSpanMs);
    }

    return { startDate: start, endDate: end };
  }, [trackersWithStats, groupEvents, targets]);

  // Aggregate into unified TimelineEvent array across all continuous history
  const allTimelineEvents = useMemo<TimelineEvent[]>(() => {
    const list: TimelineEvent[] = [];

    // 1. Tracker Join Dates
    trackersWithStats.forEach(({ tracker }, idx) => {
      if (tracker.join_date) {
        const joinTime = new Date(tracker.join_date);
        if (!isNaN(joinTime.getTime())) {
          list.push({
            id: `join-${tracker.id}`,
            trackerId: tracker.id,
            trackerSlug: tracker.slug,
            trackerName: tracker.name,
            trackerAbbr: trackerLabel(tracker),
            type: "join",
            timestamp: joinTime,
            title: `Joined ${tracker.name}`,
            subtitle: tracker.platform ? `Platform: ${tracker.platform}` : "Tracker account created",
            color: getTrackerColor(idx),
          });
        }
      }
    });

    // 2. Group Events (skip initial placement events - only show promotions and demotions)
    groupEvents.forEach((ev) => {
      if (ev.event_type === "initial") return;

      const trackerInfo = trackerMap.get(ev.tracker_id);
      const trackerName = trackerInfo?.tracker.name || `Tracker #${ev.tracker_id}`;
      const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
      const color = trackerInfo ? getTrackerColor(trackerInfo.index) : "#64748b";

      // Look up target user group in tracker definition for perks/tier
      const targetGroupDef = trackerInfo?.tracker.definition?.user_groups?.find(
        (g) => g.name.toLowerCase() === ev.to_group.toLowerCase()
      );

      let eventType: TimelineEventType = "promotion";
      let title = `Promoted to ${ev.to_group}`;
      if (ev.event_type === "demotion") {
        eventType = "demotion";
        title = `Demoted to ${ev.to_group}`;
      }

      const perks = targetGroupDef?.unlocks?.map((u) => ({
        type: u.type,
        title: u.type
          .replace(/([A-Z])/g, " $1")
          .replace(/^./, (s) => s.toUpperCase()),
        count: u.count,
        one_time: u.one_time,
      }));

      list.push({
        id: `ge-${ev.id}`,
        rawEventId: ev.id,
        trackerId: ev.tracker_id,
        trackerSlug: trackerInfo?.tracker.slug,
        trackerName,
        trackerAbbr,
        type: eventType,
        timestamp: new Date(ev.timestamp),
        title,
        subtitle: ev.from_group ? `${ev.from_group} → ${ev.to_group}` : `Rank: ${ev.to_group}`,
        fromGroup: ev.from_group,
        toGroup: ev.to_group,
        tier: targetGroupDef?.tier,
        perks,
        color,
        isManual: true,
      });
    });

    // 3. Targets Achieved / Milestones Reached
    targets.forEach((target) => {
      if (target.is_completed && target.achieved_at) {
        const achievedTime = new Date(target.achieved_at);
        if (!isNaN(achievedTime.getTime())) {
          const trackerInfo = trackerMap.get(target.tracker_id);
          const trackerName = trackerInfo?.tracker.name || `Tracker #${target.tracker_id}`;
          const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
          const color = trackerInfo ? getTrackerColor(trackerInfo.index) : "#64748b";

          // If milestone target, find perks in definition
          const milestoneDef = trackerInfo?.tracker.definition?.milestones?.find(
            (m) => m.name.toLowerCase() === target.target_ref.toLowerCase()
          );

          const perks = milestoneDef?.unlocks?.map((u) => ({
            type: u.type,
            title: u.type
              .replace(/([A-Z])/g, " $1")
              .replace(/^./, (s) => s.toUpperCase()),
            count: u.count,
            one_time: u.one_time,
          }));

          list.push({
            id: `target-${target.id}`,
            trackerId: target.tracker_id,
            trackerSlug: trackerInfo?.tracker.slug,
            trackerName,
            trackerAbbr,
            type: "milestone",
            timestamp: achievedTime,
            title:
              target.target_type === "milestone"
                ? `Milestone: ${target.target_ref}`
                : `Target Achieved: ${target.target_ref}`,
            subtitle: target.target_value ? `Requirement met (${target.target_value})` : "Goal achieved",
            perks,
            color,
          });
        }
      }
    });

    return list;
  }, [trackersWithStats, groupEvents, targets, trackerMap]);

  // Delete event handler
  const handleDeleteGroupEvent = async (id: number) => {
    await deleteGroupEvent(id);
    await loadTimelineData();
  };

  // Filter counts calculation
  const counts = useMemo(() => {
    let all = 0;
    let promotions = 0;
    let demotions = 0;
    let milestones = 0;
    let joins = 0;

    allTimelineEvents.forEach((ev) => {
      if (selectedTrackerId !== "all" && ev.trackerId !== selectedTrackerId) {
        return;
      }
      all++;
      if (ev.type === "promotion" || ev.type === "initial") promotions++;
      else if (ev.type === "demotion") demotions++;
      else if (ev.type === "milestone") milestones++;
      else if (ev.type === "join") joins++;
    });

    return { all, promotions, demotions, milestones, joins };
  }, [allTimelineEvents, selectedTrackerId]);

  // Tracker-specific event counts for tracker filter pills
  const trackerEventCounts = useMemo(() => {
    const map: Record<number, number> = {};
    allTimelineEvents.forEach((ev) => {
      map[ev.trackerId] = (map[ev.trackerId] || 0) + 1;
    });
    return map;
  }, [allTimelineEvents]);

  // Filtered timeline events to display on the canvas
  const filteredEvents = useMemo(() => {
    return allTimelineEvents.filter((ev) => {
      // 1. Tracker Filter
      if (selectedTrackerId !== "all" && ev.trackerId !== selectedTrackerId) {
        return false;
      }

      // 2. Category Filter
      if (selectedCategory === "all") return true;
      if (selectedCategory === "promotions") return ev.type === "promotion" || ev.type === "initial";
      if (selectedCategory === "demotions") return ev.type === "demotion";
      if (selectedCategory === "milestones") return ev.type === "milestone";
      if (selectedCategory === "joins") return ev.type === "join";
      return true;
    });
  }, [allTimelineEvents, selectedTrackerId, selectedCategory]);

  const timelineSubtitle = useMemo(() => {
    const sMonth = startDate.toLocaleString(undefined, { month: "short", year: "numeric" });
    return `Continuous career history • ${sMonth} to Present`;
  }, [startDate]);

  return (
    <div className="space-y-6">
      {/* 1. Header & Navigation Helper Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v1.5M3 21v-6m0 0 2.77-.693a9 9 0 0 1 6.208.682l.108.054a9 9 0 0 0 6.086.71l3.114-.732a48.524 48.524 0 0 1-.005-10.499l-3.11.732a9 9 0 0 1-6.085-.711l-.108-.054a9 9 0 0 0-6.208-.682L3 4.5M3 15V4.5" />
              </svg>
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Timeline
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {timelineSubtitle}
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsHistoryDrawerOpen(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 shadow-2xs hover:shadow-xs transition-all cursor-pointer self-start sm:self-auto"
        >
          <svg className="w-4 h-4 text-blue-500" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          </svg>
          <span>Event History</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 font-bold">
            {groupEvents.length}
          </span>
        </button>
      </div>

      {/* 2. KPI Summary Bar across Full Career History */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 dark:text-slate-500 text-xs font-medium mb-1">
            <span>Career Events</span>
            <span className="w-2 h-2 rounded-full bg-blue-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100">
            {counts.all}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Total recorded milestones
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 dark:text-slate-500 text-xs font-medium mb-1">
            <span>Promotions</span>
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {counts.promotions}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Tier & group rank upgrades
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 dark:text-slate-500 text-xs font-medium mb-1">
            <span>Milestones Reached</span>
            <span className="w-2 h-2 rounded-full bg-purple-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-purple-600 dark:text-purple-400">
            {counts.milestones}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Fleet targets achieved
          </div>
        </div>

        <div className="rounded-xl p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-400 dark:text-slate-500 text-xs font-medium mb-1">
            <span>Trackers Joined</span>
            <span className="w-2 h-2 rounded-full bg-sky-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-sky-600 dark:text-sky-400">
            {counts.joins}
          </div>
          <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
            Total fleet memberships
          </div>
        </div>
      </div>

      {/* 3. Filter Bar (Categories & Trackers with Custom Dropdowns) */}
      <TimelineFilterBar
        trackers={trackers}
        selectedTrackerId={selectedTrackerId}
        onSelectTracker={setSelectedTrackerId}
        selectedCategory={selectedCategory}
        onSelectCategory={(c) => setSelectedCategory(c)}
        counts={counts}
        trackerEventCounts={trackerEventCounts}
      />

      {/* 4. Continuous Canvas or Loading / Empty State */}
      {isLoading ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-16 text-center space-y-3 shadow-sm">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Loading timeline events...
          </p>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 p-6 text-center space-y-2">
          <p className="text-xs text-rose-600 dark:text-rose-400 font-bold">{error}</p>
          <button
            type="button"
            onClick={() => loadTimelineData(true)}
            className="text-xs text-rose-700 underline font-semibold cursor-pointer"
          >
            Retry Loading
          </button>
        </div>
      ) : filteredEvents.length === 0 ? (
        /* Empty State */
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={springTransition}
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center space-y-4 shadow-sm"
        >
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              No progression events recorded yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {selectedTrackerId !== "all" || selectedCategory !== "all"
                ? "No events matched the selected filter criteria. Try clearing your filters or switching to another category."
                : "Promotions, demotions, target achievements, and tracker join dates will automatically plot along the continuous timeline as your trackers progress."}
            </p>
          </div>

          {(selectedTrackerId !== "all" || selectedCategory !== "all") && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedTrackerId("all");
                  setSelectedCategory("all");
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Clear Filters
              </button>
            </div>
          )}
        </motion.div>
      ) : (
        /* Continuous Horizontal Timeline Canvas */
        <HorizontalTimelineCanvas
          events={filteredEvents}
          startDate={startDate}
          endDate={endDate}
          onDeleteEvent={handleDeleteGroupEvent}
        />
      )}

      {/* Slide-over Group Event History & Edit Drawer */}
      <GroupEventHistoryDrawer
        isOpen={isHistoryDrawerOpen}
        onClose={() => setIsHistoryDrawerOpen(false)}
        events={groupEvents}
        trackers={trackers}
        onEventUpdated={loadTimelineData}
      />
    </div>
  );
};
