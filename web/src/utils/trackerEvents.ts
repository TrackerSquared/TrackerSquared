import type { TrackerEvent, TrackerEventKind } from "../types/trackerEvents.ts";

// A running event whose tracker doesn't say when it ends. Its ends_at is a
// guess that moves with each sync, so it's never shown as the end.
export function hasUnknownEnd(event: Pick<TrackerEvent, "state" | "ends_at_estimated">): boolean {
    return event.state === "active" && event.ends_at_estimated;
}

// Sorts running events by the soonest to end, those with an unknown end last.
export function bySoonestEnd(a: TrackerEvent, b: TrackerEvent): number {
    return Number(hasUnknownEnd(a)) - Number(hasUnknownEnd(b)) || a.ends_at.getTime() - b.ends_at.getTime();
}

// What the server compares to refuse an overlapping event with a 409: unended
// events of the same kind whose times overlap or touch.
export function findOverlapping(
    events: readonly TrackerEvent[],
    kind: TrackerEventKind,
    start: Date,
    end: Date,
    excludeId?: number,
): TrackerEvent | undefined {
    return events
        .filter(
            (e) =>
                e.id !== excludeId &&
                e.kind === kind &&
                e.state !== "ended" &&
                e.starts_at.getTime() <= end.getTime() &&
                e.ends_at.getTime() >= start.getTime(),
        )
        .sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime())[0];
}

// The smallest range covering both.
export function mergedRange(a: { start: Date; end: Date }, b: { start: Date; end: Date }): { start: Date; end: Date } {
    return {
        start: new Date(Math.min(a.start.getTime(), b.start.getTime())),
        end: new Date(Math.max(a.end.getTime(), b.end.getTime())),
    };
}

// The event's times widened to cover a range that overlaps it. An unknown end
// isn't the event's own, so the range's end is used even when it's earlier.
export function extendedRange(event: TrackerEvent, range: { start: Date; end: Date }): { start: Date; end: Date } {
    const merged = mergedRange({ start: event.starts_at, end: event.ends_at }, range);
    return hasUnknownEnd(event) ? { start: merged.start, end: range.end } : merged;
}

/**
 * Why the server would refuse these times, or null if it wouldn't. An edit
 * only moves an event forward: a running event can't start in the future
 * again, and an ended one can't reopen.
 */
export function timesProblem(start: Date, end: Date, now: Date, editing?: TrackerEvent): string | null {
    if (end.getTime() <= start.getTime()) return "The end must be after the start.";
    if (!editing) return null;
    if (editing.state === "active" && start.getTime() > now.getTime()) {
        return "This event has started, so its start can't move into the future.";
    }
    if (editing.state === "ended" && end.getTime() > now.getTime()) {
        return "This event has ended, so its end can't move into the future.";
    }
    return null;
}

// Events by stored state: running first (soonest to end), then the soonest to start, then the
// latest to end.
export function groupTrackerEvents(events: readonly TrackerEvent[]) {
    const by = (state: TrackerEvent["state"]) => events.filter((e) => e.state === state);
    return {
        active: by("active").sort(bySoonestEnd),
        scheduled: by("scheduled").sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime()),
        ended: by("ended").sort((a, b) => b.ends_at.getTime() - a.ends_at.getTime()),
    };
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

// Local midnight at or before a time, and at or after it.
function floorDay(ms: number): number {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}
function ceilDay(ms: number): number {
    const floor = floorDay(ms);
    return floor === ms ? ms : floorDay(floor + DAY_MS + 2 * HOUR_MS);
}

/**
 * The span of time the timeline picker shows: whole local days covering now
 * and the selected range with some room either side, at least `minDays` long.
 */
export function timelineWindow(start: Date, end: Date, now: Date, minDays = 10): { start: number; end: number } {
    const lo = Math.min(start.getTime(), now.getTime());
    const hi = Math.max(end.getTime(), now.getTime());
    const pad = Math.max((hi - lo) * 0.15, 12 * HOUR_MS);
    const from = floorDay(Math.min(lo - pad, now.getTime() - DAY_MS));
    // A day and a bit past the minimum, back to midnight, so a clock change in
    // between still ends it on a midnight.
    const to = Math.max(ceilDay(hi + pad), floorDay(from + minDays * DAY_MS + 2 * HOUR_MS));
    return { start: from, end: to };
}

/** Local midnights to label across a window, at most about `maxLabels` of them. */
export function timelineTicks(window: { start: number; end: number }, maxLabels = 12): number[] {
    const days = Math.round((window.end - window.start) / DAY_MS);
    const step = Math.max(1, Math.ceil(days / maxLabels));
    const ticks: number[] = [];
    for (let t = window.start, i = 0; t < window.end; i++) {
        if (i % step === 0) ticks.push(t);
        // Step a day and a bit, then back to midnight, so DST changes don't drift.
        t = floorDay(t + DAY_MS + 2 * HOUR_MS);
    }
    return ticks;
}

/** A time rounded to the nearest step, e.g. 15 minutes. */
export function snapTime(ms: number, stepMs: number): number {
    return Math.round(ms / stepMs) * stepMs;
}

export interface FreeleechBand {
    kind: TrackerEventKind;
    // Milliseconds, cut to the window asked for.
    start: number;
    end: number;
    // The event began inside the window, not before it, so start is its real start.
    startsInWindow: boolean;
}

/**
 * The stretches of a chart's window, from `minMs` to `maxMs`, that events
 * covered, in start order. Upcoming events haven't happened, so they're left
 * out; a running one is cut off at the window's end.
 */
export function freeleechBands(events: readonly TrackerEvent[], minMs: number, maxMs: number): FreeleechBand[] {
    return events
        .filter((e) => e.state !== "scheduled")
        .map((e) => ({
            kind: e.kind,
            start: Math.max(e.starts_at.getTime(), minMs),
            end: Math.min(e.ends_at.getTime(), maxMs),
            startsInWindow: e.starts_at.getTime() >= minMs,
        }))
        .filter((b) => b.start < b.end)
        .sort((a, b) => a.start - b.start);
}

/** Each tracker's running events, by its slug, soonest to end first. Trackers with none are left out. */
export function runningByTracker(events: readonly TrackerEvent[]): Map<string, TrackerEvent[]> {
    const running = new Map<string, TrackerEvent[]>();
    for (const e of events) {
        if (e.state !== "active") continue;
        running.set(e.tracker_slug, [...(running.get(e.tracker_slug) ?? []), e]);
    }
    for (const list of running.values()) list.sort(bySoonestEnd);
    return running;
}
