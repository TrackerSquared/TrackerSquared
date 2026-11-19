import type { GroupEvent } from "../../types/tracker";

const DAY = 86400_000;

export interface GroupChange {
  event: GroupEvent;
  // How long the tracker sat in the group it left (ms): from its previous
  // event to this one. Null when nothing earlier was recorded.
  heldMs: number | null;
}

// Promotions and demotions, newest first, each with how long the tracker had
// been in its previous group. A tracker's first recorded group ("initial")
// isn't a change, so it's left out, but it still starts the clock.
export function groupChanges(events: GroupEvent[]): GroupChange[] {
  const previous = new Map<string, Date>();
  const changes: GroupChange[] = [];
  for (const event of [...events].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())) {
    const before = previous.get(event.tracker_slug);
    previous.set(event.tracker_slug, event.timestamp);
    if (event.event_type === "initial") continue;
    changes.push({ event, heldMs: before ? event.timestamp.getTime() - before.getTime() : null });
  }
  return changes.reverse();
}

export interface GroupStats {
  // Changes in the last 30 days.
  promotions30d: number;
  demotions30d: number;
  latest: GroupChange | null;
  // The tracker that has been in its current group longest, by its latest
  // event (initial included), of the trackers given.
  longestHeld: { trackerSlug: string; group: string; ms: number } | null;
}

// The figures for the short, summary form of the group changes tile.
export function groupStats(events: GroupEvent[], trackerSlugs: Set<string>, now: number = Date.now()): GroupStats {
  const changes = groupChanges(events);
  const recent = changes.filter((c) => now - c.event.timestamp.getTime() <= 30 * DAY);
  const current = new Map<string, GroupEvent>();
  for (const e of events) {
    if (!trackerSlugs.has(e.tracker_slug)) continue;
    const seen = current.get(e.tracker_slug);
    if (!seen || e.timestamp > seen.timestamp) current.set(e.tracker_slug, e);
  }
  let longestHeld: GroupStats["longestHeld"] = null;
  for (const e of current.values()) {
    const ms = now - e.timestamp.getTime();
    if (!longestHeld || ms > longestHeld.ms) longestHeld = { trackerSlug: e.tracker_slug, group: e.to_group, ms };
  }
  return {
    promotions30d: recent.filter((c) => c.event.event_type === "promotion").length,
    demotions30d: recent.filter((c) => c.event.event_type === "demotion").length,
    latest: changes[0] ?? null,
    longestHeld,
  };
}
