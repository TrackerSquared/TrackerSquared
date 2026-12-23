import { Fragment } from "react"
import { useNow } from "../../hooks/useNow"
import { FreeleechIcon } from "../../components/tracker/ProgressionIcons"
import { formatDate } from "../../utils/format"
import { hasUnknownEnd } from "../../utils/trackerEvents"
import { hasFreeleechPerk } from "../../utils/trackers"
import type { Tracker } from "../../types/tracker"
import { TRACKER_EVENT_KIND_LABELS, TRACKER_EVENT_KIND_SHORT, type TrackerEvent } from "../../types/trackerEvents"
import { eventEnd, eventTimeLeft } from "./trackerEventsUi"
import { EventProgressBar } from "./EventProgressBar"

interface TrackerFreeleechLineProps {
    tracker: Pick<Tracker, "active_unlocks" | "last_group_event">
    // Running events, soonest to end first.
    active: TrackerEvent[]
    // Upcoming events, soonest to start first.
    scheduled: TrackerEvent[]
    onOpen: (event: TrackerEvent) => void
}


const entryClass = "inline-flex items-center gap-2 px-2 py-0.5 rounded-lg text-xs hover:bg-muted transition-colors cursor-pointer"

// The tracker header's freeleech line, under its sources. A group with the
// freeleech perk fills its star in gold, and the tooltip says why. Then each
// running event with how far through it is, or the next one to start when
// none is running.
// Other upcoming events fold into a count. Each entry opens its event.
export function TrackerFreeleechLine({ tracker, active, scheduled, onOpen }: TrackerFreeleechLineProps) {
    const now = useNow(30_000)
    const shown = active.length > 0 ? active : scheduled.slice(0, 1)
    const later = active.length > 0 ? scheduled : scheduled.slice(1)
    const perk = hasFreeleechPerk(tracker)
    if (!perk && shown.length === 0) return null
    const perkGroup = tracker.last_group_event?.to_group ?? "your group"
    // One event gets a long bar and its end time; two share the line.
    const single = shown.length === 1

    return (
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-2.5 border-t border-line-subtle">
            <span
                title={perk ? `Always on: your group, ${perkGroup}, gives freeleech on everything for as long as you hold it` : undefined}
                className="inline-flex items-center gap-1.5 text-2xs font-bold text-fg-subtle uppercase tracking-wider mr-1"
            >
                <FreeleechIcon className={`w-3.5 h-3.5 ${perk ? "tone-perk text-tone-fg" : "text-success-fg"}`} strokeWidth={2} fill={perk ? "currentColor" : "none"} />
                Freeleech
            </span>

            {shown.map((event, i) => (
                <Fragment key={event.id}>
                    {i > 0 && <span className="w-px h-3.5 bg-line" aria-hidden />}
                    <EventEntry event={event} now={now} single={single} covered={perk} onOpen={onOpen} />
                </Fragment>
            ))}

            {later.length > 0 && (
                <button
                    type="button"
                    onClick={() => onOpen(later[0])}
                    title={later
                        .map((e) => `${TRACKER_EVENT_KIND_LABELS[e.kind]} starts ${formatDate(e.starts_at, true)}`)
                        .join("\n")}
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-soft text-accent-strong ring-1 ring-inset ring-accent-line hover:bg-accent-line transition-colors cursor-pointer"
                >
                    +{later.length} upcoming
                </button>
            )}
        </div>
    )
}

function EventEntry({ event, now, single, covered, onOpen }: { event: TrackerEvent; now: number; single: boolean; covered: boolean; onOpen: (e: TrackerEvent) => void }) {
    const running = event.state === "active"
    const label = TRACKER_EVENT_KIND_LABELS[event.kind]
    const timing = eventTimeLeft(event, now)

    return (
        <button
            type="button"
            onClick={() => onOpen(event)}
            title={`${label}: ${formatDate(event.starts_at, true)} → ${eventEnd(event)}.${covered ? " Your perk already gives freeleech." : ""} Click to show it.`}
            className={entryClass}
        >
            <span className="font-semibold text-fg-secondary">{TRACKER_EVENT_KIND_SHORT[event.kind]}</span>
            <EventProgressBar event={event} now={now} className={single ? "w-40 sm:w-64" : "w-20 sm:w-28"} />
            <span className={`tabular-nums ${running ? "text-fg-muted" : "text-accent-fg font-semibold"}`}>{timing}</span>
            {covered && <span className="text-fg-subtle">· covered by perk</span>}
            {single && !covered && !hasUnknownEnd(event) && (
                <span className="hidden sm:inline text-fg-subtle">
                    · {running ? `ends ${formatDate(event.ends_at, true)}` : `${formatDate(event.starts_at, true)} → ${formatDate(event.ends_at, true)}`}
                </span>
            )}
        </button>
    )
}
