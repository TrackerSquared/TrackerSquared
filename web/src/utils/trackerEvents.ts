import type { TrackerEvent, TrackerEventKind } from "../types/trackerEvents.ts";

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

// Events by stored state: running first, then the soonest to start, then the
// latest to end.
export function groupTrackerEvents(events: readonly TrackerEvent[]) {
    const by = (state: TrackerEvent["state"]) => events.filter((e) => e.state === state);
    return {
        active: by("active").sort((a, b) => a.ends_at.getTime() - b.ends_at.getTime()),
        scheduled: by("scheduled").sort((a, b) => a.starts_at.getTime() - b.starts_at.getTime()),
        ended: by("ended").sort((a, b) => b.ends_at.getTime() - a.ends_at.getTime()),
    };
}
