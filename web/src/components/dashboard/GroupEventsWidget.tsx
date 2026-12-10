import { queries } from "../../api/queries";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSettings } from "../../context/SettingsContext";
import type { GroupEvent, Tracker } from "../../types/tracker";
import { formatTimestamp, getTimestampTooltip } from "../../utils/format";
import { trackerLabel } from "../../utils/trackers";
import { GroupEventHistoryDrawer } from "../analytics/timeline/GroupEventHistoryDrawer";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { FittedList } from "./FittedList";
import { StatCards, type Stat } from "./StatCards";
import { TileMessage, TileSkeleton } from "./TileStates";
import { compactAge } from "./attention";
import { groupChanges, groupStats, type GroupChange } from "./groupChanges";
import { atLeast, showsStatCards } from "./widgetSize";
import type { WidgetProps } from "./types";

const BADGE_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 0 1-.982-3.172M9.497 14.25a7.454 7.454 0 0 0 .981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 0 0 7.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 0 0 2.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 0 1 2.916.52 6.003 6.003 0 0 1-5.395 4.972m0 0a6.726 6.726 0 0 1-2.749 1.35m0 0a6.772 6.772 0 0 1-3.044 0" />
  </svg>
);

function DirectionMark({ event }: { event: GroupEvent }) {
  const promoted = event.event_type === "promotion";
  return (
    <span
      className={`shrink-0 w-4 h-4 rounded-full inline-flex items-center justify-center text-3xs font-black ${
        promoted
          ? "bg-success-soft text-success-fg"
          : "bg-danger-soft text-danger-fg"
      }`}
      title={promoted ? "Promoted" : "Demoted"}
    >
      {promoted ? "↑" : "↓"}
    </span>
  );
}

// One change: the new group, the tracker and when. Wide rows put each on
// its own column; the widest also say how long the tracker spent in the
// group it left.
function ChangeLine({
  change: { event, heldMs },
  tracker,
  wide,
  showHeld,
  onOpen,
}: {
  change: GroupChange;
  tracker?: Tracker;
  wide: boolean;
  showHeld: boolean;
  onOpen: () => void;
}) {
  const { settings } = useSettings();
  const name = tracker ? trackerLabel(tracker) : event.tracker_slug;
  const when = (
    <span title={getTimestampTooltip(event.timestamp, settings.timeFormat)}>{formatTimestamp(event.timestamp, settings.timeFormat)}</span>
  );
  const body = (
    <>
      <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
      {wide && <span className="w-12 shrink-0 text-xs font-semibold text-fg-secondary truncate">{name}</span>}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-xs min-w-0">
          <DirectionMark event={event} />
          <span className="font-semibold text-fg truncate">{event.to_group}</span>
          {event.from_group && <span className="text-fg-subtle truncate">from {event.from_group}</span>}
        </div>
        {!wide && (
          <div className="mt-0.5 text-2xs text-fg-subtle truncate">
            {name} · {when}
          </div>
        )}
      </div>
      {showHeld && (
        <span
          className="w-24 shrink-0 text-2xs text-fg-muted truncate"
          title={event.from_group ? `Time spent in ${event.from_group}` : "Time in the previous group"}
        >
          {heldMs != null && `after ${compactAge(heldMs)}`}
        </span>
      )}
      {wide && <span className="w-28 shrink-0 text-right text-2xs text-fg-subtle truncate">{when}</span>}
    </>
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-3 min-w-0 w-full h-full overflow-hidden -mx-3.5 px-3.5 text-left cursor-pointer hover:bg-muted transition-colors"
    >
      {body}
    </button>
  );
}

// The latest promotions and demotions across all trackers, one per row of
// height, each opening the group event history filtered to its tracker. From
// five columns wide, the tracker and time get columns of their own; from
// seven, each row also shows how long the tracker had been in the group it
// left.
//
// Short tiles show the key figures instead: the latest change, the last 30
// days' promotions and demotions, and the tracker longest in its group.
export function GroupEventsWidget({ trackersWithStats, loading, size }: WidgetProps) {
  const { data, isLoading, error, refetch } = useQuery(queries.groupEvents.list());
  const trackerList = useMemo(() => trackersWithStats.map(({ tracker }) => tracker), [trackersWithStats]);
  const trackers = useMemo(() => new Map(trackerList.map((tracker) => [tracker.slug, tracker])), [trackerList]);
  // The tracker whose history the drawer shows, or null while it's closed.
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const openHistory = (trackerSlug: string) => setHistoryFor(trackerSlug);
  const changes = useMemo(() => groupChanges(data ?? []), [data]);
  const stats = useMemo(() => groupStats(data ?? [], new Set(trackers.keys())), [data, trackers]);
  const labelOf = (id: string) => {
    const t = trackers.get(id);
    return t ? trackerLabel(t) : id;
  };

  const latest = stats.latest?.event;
  const longest = stats.longestHeld;
  const figures: Stat[] = [
    ...(latest
      ? [
          {
            key: "latest",
            label: "Latest",
            value: latest.to_group,
            detail: `${labelOf(latest.tracker_slug)} · ${latest.event_type === "promotion" ? "promoted" : "demoted"}`,
            tone: latest.event_type === "promotion" ? ("good" as const) : ("bad" as const),
            onClick: () => openHistory(latest.tracker_slug),
          },
        ]
      : []),
    { key: "promotions", label: "Promotions", value: stats.promotions30d, detail: "last 30 days", tone: stats.promotions30d > 0 ? "good" : "default" },
    { key: "demotions", label: "Demotions", value: stats.demotions30d, detail: "last 30 days", tone: stats.demotions30d > 0 ? "bad" : "default" },
    ...(longest
      ? [
          {
            key: "longest",
            label: "Longest in group",
            value: compactAge(longest.ms),
            detail: `${labelOf(longest.trackerSlug)} · ${longest.group}`,
            onClick: () => openHistory(longest.trackerSlug),
          },
        ]
      : []),
  ];

  return (
    <DashboardTile
      title="Group changes"
      icon={BADGE_ICON}
      iconClassName="tone-rank text-tone-fg"
      link={{ to: "/analytics?tab=timeline", label: "Timeline" }}
      flush
    >
      {/* Waits for the trackers too, to name each change's tracker. */}
      {(isLoading && !data) || loading ? (
        <TileSkeleton size={size} />
      ) : error ? (
        <TileMessage tone="error">Couldn't load group changes.</TileMessage>
      ) : changes.length === 0 ? (
        <TileMessage>No promotions or demotions recorded yet.</TileMessage>
      ) : showsStatCards(size) ? (
        <StatCards stats={figures} w={size.w} />
      ) : (
        <FittedList
          items={changes}
          h={size.h}
          render={(change) => (
            <ChangeLine
              change={change}
              tracker={trackers.get(change.event.tracker_slug)}
              wide={atLeast(size, { w: 5 })}
              showHeld={atLeast(size, { w: 7 })}
              onOpen={() => openHistory(change.event.tracker_slug)}
            />
          )}
        />
      )}

      <GroupEventHistoryDrawer
        isOpen={historyFor !== null}
        onClose={() => setHistoryFor(null)}
        events={data ?? []}
        trackers={trackerList}
        trackerSlug={historyFor ?? undefined}
        onEventUpdated={async () => {
          await refetch();
        }}
      />
    </DashboardTile>
  );
}
