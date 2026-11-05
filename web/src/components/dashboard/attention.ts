import type { Tracker, TrackerWithStats } from "../../types/tracker";
import { sourceProblems } from "../../utils/sources.ts";
import type { TrackerWarningEntry } from "../tracker/TrackerWarningsList";

export interface FleetHealth {
  // Trackers with stale or failing sources: failing first, then stale.
  problems: TrackerWarningEntry[];
  // Active trackers whose sources haven't produced data yet.
  waiting: Tracker[];
  // Active trackers with no sources enabled, so nothing is collected.
  noSources: Tracker[];
  activeCount: number;
  pausedCount: number;
  // The active tracker whose newest data is oldest, i.e. the stalest one.
  oldest: { tracker: Tracker; lastSync: Date } | null;
}

// Everything the attention tile shows, worked out from the stats list.
export function summariseFleetHealth(trackersWithStats: TrackerWithStats[], now: number = Date.now()): FleetHealth {
  const health: FleetHealth = { problems: [], waiting: [], noSources: [], activeCount: 0, pausedCount: 0, oldest: null };

  for (const { tracker, sources } of trackersWithStats) {
    if (!tracker.is_active) {
      health.pausedCount++;
      continue;
    }
    health.activeCount++;

    const problems = sourceProblems(true, sources, now);
    if (problems.length > 0) health.problems.push({ tracker, problems });

    if (sources.length === 0) {
      health.noSources.push(tracker);
      continue;
    }
    if (sources.some((s) => s.status === "new")) health.waiting.push(tracker);

    // A tracker's freshness is its newest data from any source.
    const synced = sources.flatMap((s) => (s.last_sync ? [s.last_sync] : []));
    if (synced.length === 0) continue;
    const lastSync = new Date(Math.max(...synced.map((d) => d.getTime())));
    if (!health.oldest || lastSync < health.oldest.lastSync) health.oldest = { tracker, lastSync };
  }

  const failing = (e: TrackerWarningEntry) => Number(e.problems.some((p) => p.status === "error"));
  health.problems.sort((a, b) => failing(b) - failing(a) || a.tracker.name.localeCompare(b.tracker.name));
  return health;
}
