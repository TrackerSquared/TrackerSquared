import { queries } from "../../api/queries";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNow } from "../../hooks/useNow";
import type { Tracker } from "../../types/tracker";
import { TRACKER_EVENT_KIND_LABELS, TRACKER_EVENT_KIND_SHORT, type TrackerEvent } from "../../types/trackerEvents";
import { formatDate } from "../../utils/format";
import { trackerLabel } from "../../utils/trackers";
import { FreeleechIcon } from "../tracker/ProgressionIcons";
import { EventProgressBar } from "../../ui/tracker-events/EventProgressBar";
import { eventTimeLeft } from "../../ui/tracker-events/trackerEventsUi";
import { TrackerEventsDrawer } from "../../ui/tracker-events/TrackerEventsDrawer";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { FittedList } from "./FittedList";
import { StatCards, type Stat } from "./StatCards";
import { TileMessage, TileSkeleton } from "./TileStates";
import { freeleechStats, widgetEvents } from "./freeleechEvents";
import { showsStatCards } from "./widgetSize";
import type { WidgetProps } from "./types";

// Full class names so Tailwind can find them.
const TIMING_CLASS: Record<TrackerEvent["state"], string> = {
  active: "text-success-fg font-semibold",
  scheduled: "text-accent-fg font-semibold",
  ended: "text-fg-subtle",
};

// One event: the tracker and kind, then how far it is from starting or
// ending. A running event also shows how far through it is.
function EventLine({ event, tracker, now, onOpen }: { event: TrackerEvent; tracker?: Tracker; now: number; onOpen: () => void }) {
  const name = tracker ? trackerLabel(tracker) : event.tracker_slug;
  const ended = event.state === "ended";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex items-center gap-3 min-w-0 w-full h-full overflow-hidden -mx-3.5 px-3.5 text-left cursor-pointer hover:bg-muted transition-colors"
      title={`${name} ${TRACKER_EVENT_KIND_LABELS[event.kind].toLowerCase()}: ${formatDate(event.starts_at, true)} → ${formatDate(event.ends_at, true)}`}
    >
      <TrackerAvatar slug={tracker?.slug} name={tracker?.name} label={tracker?.definition?.abbr} size="xs" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5 text-xs min-w-0">
          <span className={`font-semibold truncate ${ended ? "text-fg-muted" : "text-fg"}`}>{name}</span>
          <span className="shrink-0 text-2xs text-fg-subtle">{TRACKER_EVENT_KIND_SHORT[event.kind]}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-2xs min-w-0">
          {event.state === "active" && <EventProgressBar event={event} now={now} className="flex-1 min-w-8 max-w-24" />}
          <span className={`truncate tabular-nums ${TIMING_CLASS[event.state]}`}>{eventTimeLeft(event, now)}</span>
        </div>
      </div>
    </button>
  );
}

// Freeleech across all trackers: running events first, then upcoming ones,
// then the most recent ended ones filling the rest, one per row of height.
//
// Short tiles show the key figures instead: how many are running, the one
// ending soonest, the next to start, and how many started in the last 30 days.
//
// The header's All opens a drawer of every event; a row or figure opens it
// filtered to that event's tracker.
export function FreeleechWidget({ trackersWithStats, loading, size }: WidgetProps) {
  const { data, isLoading, error } = useQuery(queries.trackerEvents.list());
  // Ticks so countdowns and progress stay right while the page is open.
  const now = useNow(30_000);
  const events = useMemo(() => widgetEvents(data ?? []), [data]);
  const stats = useMemo(() => freeleechStats(data ?? [], now), [data, now]);
  const trackerList = useMemo(() => trackersWithStats.map(({ tracker }) => tracker), [trackersWithStats]);
  const trackers = useMemo(() => new Map(trackerList.map((tracker) => [tracker.slug, tracker])), [trackerList]);
  // The drawer, filtered to a tracker or showing them all.
  const [drawer, setDrawer] = useState<{ open: boolean; trackerSlug?: string }>({ open: false });
  const openDrawer = (trackerSlug?: string) => setDrawer({ open: true, trackerSlug });
  const labelOf = (slug: string) => {
    const t = trackers.get(slug);
    return t ? trackerLabel(t) : slug;
  };

  const { endingSoonest: ending, nextStart: next } = stats;
  const figures: Stat[] = [
    {
      key: "running",
      label: "Running",
      value: stats.running,
      detail: "freeleech events",
      tone: stats.running > 0 ? "good" : "default",
      onClick: () => openDrawer(),
    },
    ...(ending
      ? [
          {
            key: "ending",
            label: "Ends soonest",
            value: eventTimeLeft(ending, now),
            detail: `${labelOf(ending.tracker_slug)} · ${TRACKER_EVENT_KIND_SHORT[ending.kind]}`,
            onClick: () => openDrawer(ending.tracker_slug),
          },
        ]
      : []),
    ...(next
      ? [
          {
            key: "next",
            label: "Next",
            value: eventTimeLeft(next, now),
            detail: `${labelOf(next.tracker_slug)} · ${TRACKER_EVENT_KIND_SHORT[next.kind]}`,
            onClick: () => openDrawer(next.tracker_slug),
          },
        ]
      : []),
    { key: "recent", label: "Last 30 days", value: stats.started30d, detail: "events started", onClick: () => openDrawer() },
  ];

  return (
    <DashboardTile
      title="Freeleech"
      icon={<FreeleechIcon strokeWidth={2} aria-hidden />}
      iconClassName="text-success-fg"
      link={{ onClick: () => openDrawer(), label: "All" }}
      flush
    >
      {/* Waits for the trackers too, to name each event's tracker. */}
      {(isLoading && !data) || loading ? (
        <TileSkeleton size={size} />
      ) : error ? (
        <TileMessage tone="error">Couldn't load freeleech events.</TileMessage>
      ) : events.length === 0 ? (
        <TileMessage>No freeleech recorded yet.</TileMessage>
      ) : showsStatCards(size) ? (
        <StatCards stats={figures} w={size.w} />
      ) : (
        <FittedList
          items={events}
          h={size.h}
          render={(event) => (
            <EventLine event={event} tracker={trackers.get(event.tracker_slug)} now={now} onOpen={() => openDrawer(event.tracker_slug)} />
          )}
        />
      )}

      <TrackerEventsDrawer
        isOpen={drawer.open}
        onClose={() => setDrawer((d) => ({ ...d, open: false }))}
        events={data ?? []}
        trackers={trackerList}
        trackerSlug={drawer.trackerSlug}
      />
    </DashboardTile>
  );
}
