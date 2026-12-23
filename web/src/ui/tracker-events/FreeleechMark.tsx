import { useNow } from "../../hooks/useNow"
import { FreeleechIcon } from "../../components/tracker/ProgressionIcons"
import type { Tracker } from "../../types/tracker"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEvent } from "../../types/trackerEvents"
import { formatDate } from "../../utils/format"
import { hasUnknownEnd } from "../../utils/trackerEvents"
import { hasFreeleechPerk } from "../../utils/trackers"
import { eventTiming } from "./trackerEventsUi"

const perkText = (tracker: Tracker) =>
    tracker.last_group_event?.to_group ? `Freeleech perk from ${tracker.last_group_event.to_group}` : "Freeleech perk from your group"

const runningText = (e: TrackerEvent, now: number) =>
    `${TRACKER_EVENT_KIND_LABELS[e.kind]} · ${eventTiming(e, now)}${hasUnknownEnd(e) ? "" : ` (${formatDate(e.ends_at, true)})`}`

// The tracker's freeleech after its name: a filled green star while an event
// runs, else a filled gold star when its group gives freeleech, else nothing.
// The tooltip says which, and when each running event ends.
export function FreeleechMark({ tracker, running, className = "w-3.5 h-3.5" }: { tracker: Tracker; running: TrackerEvent[]; className?: string }) {
    const perk = hasFreeleechPerk(tracker)
    if (running.length > 0) return <RunningMark tracker={tracker} running={running} perk={perk} className={className} />
    if (!perk) return null
    const text = perkText(tracker)
    return (
        <span role="img" aria-label={text} title={text} className="tone-perk shrink-0 inline-flex text-tone-fg">
            <FreeleechIcon className={className} strokeWidth={2} fill="currentColor" aria-hidden />
        </span>
    )
}

function RunningMark({ tracker, running, perk, className }: { tracker: Tracker; running: TrackerEvent[]; perk: boolean; className: string }) {
    // Keeps the tooltip's countdown right while the page is open.
    const now = useNow(60_000)
    const text = [
        ...running.map((e) => runningText(e, now)),
        ...(perk ? [`Also: ${perkText(tracker).toLowerCase()}`] : []),
    ].join("\n")
    return (
        <span role="img" aria-label={text} title={text} className="shrink-0 inline-flex text-success-fg">
            <FreeleechIcon className={className} strokeWidth={2} fill="currentColor" aria-hidden />
        </span>
    )
}

// For an avatar with no name beside it (the dashboard rail's strip): a small
// star disc on its top corner, green while an event runs, else gold when its
// group gives freeleech. Goes inside the avatar's relative wrapper; ringClass
// matches the surface behind it, so the disc looks cut out.
export function FreeleechBadge({ tracker, running, ringClass = "ring-surface" }: { tracker: Tracker; running: TrackerEvent[]; ringClass?: string }) {
    if (running.length > 0) return <RunningBadge running={running} ringClass={ringClass} />
    if (!hasFreeleechPerk(tracker)) return null
    const text = perkText(tracker)
    return (
        <span
            role="img"
            aria-label={text}
            title={text}
            className={`tone-perk absolute -top-1 -right-1 w-3 h-3 rounded-full bg-tone text-on-solid ring-2 ${ringClass} flex items-center justify-center`}
        >
            <FreeleechIcon className="w-2 h-2" strokeWidth={2.5} fill="currentColor" aria-hidden />
        </span>
    )
}

function RunningBadge({ running, ringClass }: { running: TrackerEvent[]; ringClass: string }) {
    const now = useNow(60_000)
    const text = running.map((e) => runningText(e, now)).join("\n")
    return (
        <span
            role="img"
            aria-label={text}
            title={text}
            className={`absolute -top-1 -right-1 w-3 h-3 rounded-full bg-success text-on-solid ring-2 ${ringClass} flex items-center justify-center`}
        >
            <FreeleechIcon className="w-2 h-2" strokeWidth={2.5} fill="currentColor" aria-hidden />
        </span>
    )
}
