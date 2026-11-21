import { queries } from "../../../api/queries";
import { useState, useMemo, useCallback, type FC } from "react";
import { useUrlState } from "../../../hooks/useUrlState";
import { oneOfParam, stringParam } from "../../../utils/viewState";
import { motion } from "motion/react";
import type { TrackerWithStats } from "../../../types/tracker";
import type {
  TimelineEvent,
  TimelineEventType,
  TimelineCategoryFilter,
} from "../../../types/analytics";
import { deleteGroupEvent } from "../../../api/progression";
import { trackerColors } from "../../../utils/theme";
import { HorizontalTimelineCanvas } from "./HorizontalTimelineCanvas";
import { GroupEventHistoryDrawer } from "./GroupEventHistoryDrawer";
import { TrackerSelect } from "../../common/TrackerSelect";
import { springTransition } from "./timelineVariants";
import { useQuery } from "@tanstack/react-query";
import { trackerLabel } from "../../../utils/trackers";
import { newPerks } from "../../../utils/groupUtils";
import { Button } from "../../ui/Button";
import { ClockIcon } from "../../ui/icons";
import { ErrorBanner } from "../../ui/ErrorBanner";
import { CountBadge, SectionCard } from "../../ui/SectionCard";
import { StatCard } from "../../ui/StatCard";

interface ProgressionTimelineTabProps {
  trackersWithStats: TrackerWithStats[];
}

const TRACKER_PARAM = stringParam;
const CATEGORY_PARAM = oneOfParam<TimelineCategoryFilter>(["all", "promotions", "demotions", "milestones", "joins"]);

export const ProgressionTimelineTab: FC<ProgressionTimelineTabProps> = ({
  trackersWithStats,
}) => {
  // Filters
  // The tracker to show, by slug; empty for every tracker (never a valid slug).
  const [selectedTrackerSlug, setSelectedTrackerSlug] = useUrlState("tracker", TRACKER_PARAM, "");
  const [selectedCategory, setSelectedCategory] = useUrlState("category", CATEGORY_PARAM, "all");
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);

  // Same keys as the dashboard widgets and Targets page, so they share data.
  const eventsQuery = useQuery(queries.groupEvents.list());
  const targetsQuery = useQuery(queries.targets.list());
  const groupEvents = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);
  const targets = useMemo(() => targetsQuery.data ?? [], [targetsQuery.data]);
  const isLoading = eventsQuery.isLoading || targetsQuery.isLoading;
  const loadError = eventsQuery.error ?? targetsQuery.error;
  const error = loadError ? loadError.message || "Failed to load timeline data" : null;

  // Edits and deletes already invalidate the events; waiting on the reload
  // lets the drawer show the new list before it closes the form.
  const refetchEvents = eventsQuery.refetch;
  const reloadEvents = useCallback(async () => {
    await refetchEvents();
  }, [refetchEvents]);

  const retryLoad = () => {
    if (eventsQuery.error) eventsQuery.refetch();
    if (targetsQuery.error) targetsQuery.refetch();
  };

  // Quick tracker map lookup
  const trackerMap = useMemo(() => {
    const map = new Map<string, { tracker: TrackerWithStats["tracker"] }>();
    trackersWithStats.forEach((tws) => map.set(tws.tracker.slug, { tracker: tws.tracker }));
    return map;
  }, [trackersWithStats]);
  // The same tracker colours as the other Analytics tabs.
  const colors = useMemo(() => trackerColors(trackersWithStats.map((t) => t.tracker)), [trackersWithStats]);

  const trackers = useMemo(
    () => trackersWithStats.map((tws) => tws.tracker),
    [trackersWithStats]
  );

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
    trackersWithStats.forEach(({ tracker }) => {
      if (tracker.join_date) {
        const joinTime = new Date(tracker.join_date);
        if (!isNaN(joinTime.getTime())) {
          list.push({
            id: `join-${tracker.slug}`,
            trackerSlug: tracker.slug,
            linkSlug: tracker.slug,
            trackerName: tracker.name,
            trackerAbbr: trackerLabel(tracker),
            type: "join",
            timestamp: joinTime,
            title: `Joined ${tracker.name}`,
            subtitle: tracker.platform ? `Platform: ${tracker.platform}` : "Tracker account created",
            color: colors.get(tracker.slug) ?? "var(--fg-muted)",
          });
        }
      }
    });

    // 2. Group Events (skip initial placement events - only show promotions and demotions)
    groupEvents.forEach((ev) => {
      if (ev.event_type === "initial") return;

      const trackerInfo = trackerMap.get(ev.tracker_slug);
      const trackerName = trackerInfo?.tracker.name || ev.tracker_slug;
      const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
      const color = colors.get(ev.tracker_slug) ?? "var(--fg-muted)";

      // Look up both groups in the tracker definition for tier and the perks that changed
      const findGroup = (name?: string | null) =>
        name
          ? trackerInfo?.tracker.definition?.user_groups?.find((g) => g.name.toLowerCase() === name.toLowerCase())
          : undefined;
      const targetGroupDef = findGroup(ev.to_group);
      const fromGroupDef = findGroup(ev.from_group);

      let eventType: TimelineEventType = "promotion";
      let title = `Promoted to ${ev.to_group}`;
      if (ev.event_type === "demotion") {
        eventType = "demotion";
        title = `Demoted to ${ev.to_group}`;
      }

      // A promotion shows what the new group adds; a demotion shows what the old group gave that's now gone.
      const perks =
        eventType === "demotion"
          ? newPerks(targetGroupDef?.unlocks, fromGroupDef?.unlocks)
          : newPerks(fromGroupDef?.unlocks, targetGroupDef?.unlocks);

      list.push({
        id: `ge-${ev.id}`,
        rawEventId: ev.id,
        trackerSlug: ev.tracker_slug,
        linkSlug: trackerInfo?.tracker.slug,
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
        definitionName: trackerInfo?.tracker.definition?.name,
        color,
        isManual: true,
      });
    });

    // 3. Targets Achieved / Milestones Reached
    targets.forEach((target) => {
      if (target.is_completed && target.achieved_at) {
        const achievedTime = new Date(target.achieved_at);
        if (!isNaN(achievedTime.getTime())) {
          const trackerInfo = trackerMap.get(target.tracker_slug);
          const trackerName = trackerInfo?.tracker.name || target.tracker_slug;
          const trackerAbbr = trackerInfo ? trackerLabel(trackerInfo.tracker) : trackerName;
          const color = colors.get(target.tracker_slug) ?? "var(--fg-muted)";

          // If milestone target, find perks in definition
          const milestoneDef = trackerInfo?.tracker.definition?.milestones?.find(
            (m) => m.name.toLowerCase() === target.target_ref.toLowerCase()
          );

          const perks = milestoneDef?.unlocks;

          list.push({
            id: `target-${target.id}`,
            trackerSlug: target.tracker_slug,
            linkSlug: trackerInfo?.tracker.slug,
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
            definitionName: trackerInfo?.tracker.definition?.name,
            color,
          });
        }
      }
    });

    return list;
  }, [trackersWithStats, groupEvents, targets, trackerMap, colors]);

  // Delete event handler
  const handleDeleteGroupEvent = async (id: number) => {
    await deleteGroupEvent(id);
    await reloadEvents();
  };

  // Filter counts calculation
  const counts = useMemo(() => {
    let all = 0;
    let promotions = 0;
    let demotions = 0;
    let milestones = 0;
    let joins = 0;

    allTimelineEvents.forEach((ev) => {
      if (selectedTrackerSlug !== "" && ev.trackerSlug !== selectedTrackerSlug) {
        return;
      }
      all++;
      if (ev.type === "promotion" || ev.type === "initial") promotions++;
      else if (ev.type === "demotion") demotions++;
      else if (ev.type === "milestone") milestones++;
      else if (ev.type === "join") joins++;
    });

    return { all, promotions, demotions, milestones, joins };
  }, [allTimelineEvents, selectedTrackerSlug]);

  // Tracker-specific event counts for tracker filter pills
  const trackerEventCounts = useMemo(() => {
    const map: Record<string, number> = {};
    allTimelineEvents.forEach((ev) => {
      map[ev.trackerSlug] = (map[ev.trackerSlug] || 0) + 1;
    });
    return map;
  }, [allTimelineEvents]);

  // The tracker filter takes other trackers off the canvas, which also
  // thins out a crowded timeline. A type card only highlights its events
  // and dims the rest, so the cards stay where they are.
  const filteredEvents = useMemo(
    () => allTimelineEvents.filter((ev) => selectedTrackerSlug === "" || ev.trackerSlug === selectedTrackerSlug),
    [allTimelineEvents, selectedTrackerSlug]
  );
  const matchesCategory = useCallback(
    (ev: TimelineEvent) => {
      switch (selectedCategory) {
        case "promotions":
          return ev.type === "promotion" || ev.type === "initial";
        case "demotions":
          return ev.type === "demotion";
        case "milestones":
          return ev.type === "milestone";
        case "joins":
          return ev.type === "join";
        default:
          return true;
      }
    },
    [selectedCategory]
  );
  const toggleCategory = (c: TimelineCategoryFilter) => setSelectedCategory(selectedCategory === c ? "all" : c);
  const isFiltered = selectedTrackerSlug !== "" || selectedCategory !== "all";

  const timelineSubtitle = useMemo(() => {
    const sMonth = startDate.toLocaleString(undefined, { month: "short", year: "numeric" });
    return `Promotions, demotions, milestones and join dates, ${sMonth} to today`;
  }, [startDate]);

  return (
    <div className="space-y-6">
      {/* Each card highlights its events on the timeline; clicking it again clears it. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Promotions"
          value={counts.promotions}
          tone="good"
          detail="Moves up a user group"
          onClick={() => toggleCategory("promotions")}
          isPressed={selectedCategory === "promotions"}
        />
        <StatCard
          label="Demotions"
          value={counts.demotions}
          tone={counts.demotions > 0 ? "bad" : "default"}
          detail="Moves down a user group"
          onClick={() => toggleCategory("demotions")}
          isPressed={selectedCategory === "demotions"}
        />
        <StatCard
          label="Milestones"
          value={counts.milestones}
          detail="Targets and milestones reached"
          onClick={() => toggleCategory("milestones")}
          isPressed={selectedCategory === "milestones"}
        />
        <StatCard
          label="Trackers joined"
          value={counts.joins}
          detail="Accounts with a join date"
          onClick={() => toggleCategory("joins")}
          isPressed={selectedCategory === "joins"}
        />
      </div>

      <SectionCard
        title="Timeline"
        badge={<CountBadge count={counts.all} noun="event" />}
        subtitle={timelineSubtitle}
        actions={
          <>
            <TrackerSelect
              value={selectedTrackerSlug}
              onChange={(v) => setSelectedTrackerSlug(String(v))}
              allOption={{ value: "", label: "All trackers" }}
              items={trackers.map((t) => ({
                value: t.slug,
                name: t.name,
                slug: t.slug,
                label: t.definition?.abbr,
                meta: trackerEventCounts[t.slug] || 0,
              }))}
              highlighted={selectedTrackerSlug !== ""}
              size="sm"
              aria-label="Filter by tracker"
            />
            {isFiltered && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedTrackerSlug("");
                  setSelectedCategory("all");
                }}
              >
                Clear filters
              </Button>
            )}
            <Button size="sm" icon={<ClockIcon className="w-4 h-4" />} onClick={() => setIsHistoryDrawerOpen(true)}>
              Event history
              <span className="text-3xs font-bold text-fg-subtle">{groupEvents.length}</span>
            </Button>
          </>
        }
      >
      {/* 4. Continuous Canvas or Loading / Empty State */}
      {isLoading ? (
        <div className="h-96 rounded-2xl bg-well animate-skeleton" />
      ) : error ? (
        <ErrorBanner message={error} onAction={retryLoad} />
      ) : filteredEvents.length === 0 ? (
        /* Empty State */
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={springTransition}
          className="rounded-2xl border border-dashed border-line p-12 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center mx-auto text-fg-subtle">
            <ClockIcon className="w-6 h-6" strokeWidth={1.5} />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h3 className="text-sm font-bold text-fg">
              No progression events recorded yet
            </h3>
            <p className="text-xs text-fg-muted leading-relaxed">
              {selectedTrackerSlug !== ""
                ? "This tracker has no events yet. Clear the filter to see every tracker."
                : "Promotions, demotions, target achievements, and tracker join dates will automatically plot along the continuous timeline as your trackers progress."}
            </p>
          </div>

          {selectedTrackerSlug !== "" && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button
                size="sm"
                onClick={() => {
                  setSelectedTrackerSlug("");
                  setSelectedCategory("all");
                }}
              >
                Clear Filters
              </Button>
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
          isHighlighted={selectedCategory === "all" ? undefined : matchesCategory}
        />
      )}
      </SectionCard>

      {/* Slide-over Group Event History & Edit Drawer */}
      <GroupEventHistoryDrawer
        isOpen={isHistoryDrawerOpen}
        onClose={() => setIsHistoryDrawerOpen(false)}
        events={groupEvents}
        trackers={trackers}
        onEventUpdated={reloadEvents}
      />
    </div>
  );
};
