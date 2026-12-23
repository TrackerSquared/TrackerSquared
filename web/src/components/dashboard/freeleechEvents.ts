import type { TrackerEvent } from "../../types/trackerEvents";
import { groupTrackerEvents, hasUnknownEnd } from "../../utils/trackerEvents.ts";

const DAY = 86400_000;

// The freeleech tile's list: running events first (soonest to end), then
// upcoming ones (soonest to start), then the rest of the space filled with
// ended ones (latest to end first).
export function widgetEvents(events: readonly TrackerEvent[]): TrackerEvent[] {
  const { active, scheduled, ended } = groupTrackerEvents(events);
  return [...active, ...scheduled, ...ended];
}

export interface FreeleechStats {
  running: number;
  // The running event that ends first, of those with a known end, and the upcoming one that starts first.
  endingSoonest: TrackerEvent | null;
  nextStart: TrackerEvent | null;
  // Events that started in the last 30 days, running ones included.
  started30d: number;
}

// The figures for the short, summary form of the freeleech tile.
export function freeleechStats(events: readonly TrackerEvent[], now: number = Date.now()): FreeleechStats {
  const { active, scheduled } = groupTrackerEvents(events);
  return {
    running: active.length,
    endingSoonest: active.find((e) => !hasUnknownEnd(e)) ?? null,
    nextStart: scheduled[0] ?? null,
    started30d: events.filter((e) => {
      const start = e.starts_at.getTime();
      return start <= now && now - start <= 30 * DAY && e.state !== "scheduled";
    }).length,
  };
}
