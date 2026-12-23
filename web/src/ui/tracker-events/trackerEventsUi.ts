import { formatDate, formatRelativeTime, twoUnitAge } from "../../utils/format"
import { hasUnknownEnd } from "../../utils/trackerEvents"
import type { TrackerEvent, TrackerEventKind } from "../../types/trackerEvents"
import type { CustomSelectOption } from "../../components/common/CustomSelect"
import { listTimeZones, localTimeZone } from "../../utils/timezone"

// What the editor is for: a new event, optionally with its kind and times
// filled in (by quick add), or an existing one. An edit with `extending` comes
// from adding times that overlap it, already widened to cover both.
export type TrackerEventEditorTarget =
    | { mode: "create"; kind?: TrackerEventKind; times?: { start: Date; end: Date } }
    | { mode: "edit"; event: TrackerEvent; extending?: { start: Date; end: Date; triggerEvents: boolean } }

// A key that changes whenever the editor should start afresh.
export function editorTargetKey(target: TrackerEventEditorTarget): string {
    return target.mode === "edit"
        ? `edit-${target.event.id}-${target.extending ? "extend" : ""}`
        : `create-${target.kind ?? ""}-${target.times?.start.getTime() ?? ""}`
}

export const TRACKER_EVENTS_SECTION_ID = "freeleech-events"

// The id of an event's row (or its edit panel) in the Freeleech section, for scrolling to it.
export const trackerEventElementId = (id: number) => `freeleech-event-${id}`

export const HOUR_MS = 3_600_000

// Lengths offered for freeleech from now, and as extensions when editing.
export const EVENT_LENGTH_PRESETS = [
    { label: "12h", ms: 12 * HOUR_MS },
    { label: "24h", ms: 24 * HOUR_MS },
    { label: "48h", ms: 48 * HOUR_MS },
    { label: "3 days", ms: 72 * HOUR_MS },
    { label: "1 week", ms: 168 * HOUR_MS },
]

export const wholeMinuteNow = () => new Date(Math.floor(Date.now() / 60_000) * 60_000)
export const wholeSecondNow = () => new Date(Math.floor(Date.now() / 1000) * 1000)

// How long until a time, e.g. "1d 3h".
function until(date: Date, now: number): string {
    const minutes = Math.floor((date.getTime() - now) / 60_000)
    return minutes < 1 ? "under a minute" : twoUnitAge(minutes)
}

const UNKNOWN_END = "end date unknown"

// When the event ends, or that nobody knows yet.
export function eventEnd(event: TrackerEvent): string {
    return hasUnknownEnd(event) ? UNKNOWN_END : formatDate(event.ends_at, true)
}

// How far the event is from starting or ending, by its stored state. Until
// the server moves states on by itself, a time can pass without the state
// changing, and this says so rather than guessing.
export function eventTiming(event: TrackerEvent, now: number): string {
    if (hasUnknownEnd(event)) return UNKNOWN_END
    switch (event.state) {
        case "active":
            return event.ends_at.getTime() > now ? `ends in ${until(event.ends_at, now)}` : "end time passed"
        case "scheduled":
            return event.starts_at.getTime() > now ? `starts in ${until(event.starts_at, now)}` : "start time passed"
        case "ended":
            return `ended ${formatRelativeTime(event.ends_at)}`
    }
}

// The same, worded for the header line, where a running event says what's left.
export function eventTimeLeft(event: TrackerEvent, now: number): string {
    return event.state === "active" && !hasUnknownEnd(event) && event.ends_at.getTime() > now ? `${until(event.ends_at, now)} left` : eventTiming(event, now)
}

// Every IANA zone the browser knows, for a searchable select. Built once.
let zoneOptions: CustomSelectOption[] | null = null
export function timeZoneOptions(): CustomSelectOption[] {
    const local = localTimeZone()
    zoneOptions ??= listTimeZones().map((zone) => ({
        value: zone,
        label: zone.replaceAll("_", " "),
        description: zone === local ? "Your time zone" : undefined,
    }))
    return zoneOptions
}
