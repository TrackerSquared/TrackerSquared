import type { DataSource, SourceStatus, Tracker, TrackerWithStats } from "../../types/tracker";
import { DATA_SOURCES, newestSync, sourceProblems, type SourceProblem } from "../../utils/sources.ts";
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
    const lastSync = newestSync(sources);
    if (!lastSync) continue;
    if (!health.oldest || lastSync < health.oldest.lastSync) health.oldest = { tracker, lastSync };
  }

  const failing = (e: TrackerWarningEntry) => Number(e.problems.some((p) => p.status === "error"));
  health.problems.sort((a, b) => failing(b) - failing(a) || a.tracker.name.localeCompare(b.tracker.name));
  return health;
}

export type SyncState = "error" | "stale" | "waiting" | "none" | "ok";

export interface SourceSync {
  source: DataSource;
  status: SourceStatus;
  // How old the source's newest data is (ms); null if none has arrived.
  ageMs: number | null;
}

export interface SyncRow {
  tracker: Tracker;
  // Enabled sources, in the app's usual source order.
  sources: SourceSync[];
  // Worst first, from sourceProblems().
  problems: SourceProblem[];
  // Age of the tracker's newest data from any source (ms); null if none.
  newestAgeMs: number | null;
  // Age of its stalest source's data (ms), of the sources with any; null if
  // none have. One source going quiet makes the whole tracker this stale.
  oldestAgeMs: number | null;
  state: SyncState;
}

const STATE_ORDER: Record<SyncState, number> = { error: 0, stale: 1, waiting: 2, none: 3, ok: 4 };

// Every active tracker's sync state: failing first, then stale, waiting for
// a first sync, no sources, then healthy ones stalest first, by their
// stalest source.
export function syncRows(trackersWithStats: TrackerWithStats[], now: number = Date.now()): SyncRow[] {
  return trackersWithStats
    .filter(({ tracker }) => tracker.is_active)
    .map(({ tracker, sources }) => {
      const problems = sourceProblems(true, sources, now);
      const newest = newestSync(sources);
      const statuses = sources.map((s) => s.status);
      const state: SyncState =
        sources.length === 0
          ? "none"
          : statuses.includes("error")
          ? "error"
          : statuses.includes("stale")
          ? "stale"
          : statuses.includes("new")
          ? "waiting"
          : "ok";
      const syncs: SourceSync[] = DATA_SOURCES.flatMap((name) =>
        sources
          .filter((s) => s.source === name)
          .map((s) => ({ source: s.source, status: s.status, ageMs: s.last_sync ? now - s.last_sync.getTime() : null }))
      );
      const ages = syncs.flatMap((s) => (s.ageMs == null ? [] : [s.ageMs]));
      return {
        tracker,
        sources: syncs,
        problems,
        newestAgeMs: newest ? now - newest.getTime() : null,
        oldestAgeMs: ages.length ? Math.max(...ages) : null,
        state,
      };
    })
    .sort(
      (a, b) =>
        STATE_ORDER[a.state] - STATE_ORDER[b.state] ||
        (b.oldestAgeMs ?? Infinity) - (a.oldestAgeMs ?? Infinity) ||
        a.tracker.name.localeCompare(b.tracker.name)
    );
}

const HOUR = 3600_000;

export interface SyncStats {
  active: number;
  // Trackers with a stale or failing source.
  outOfDate: number;
  // Trackers with new data in the last hour.
  syncedLastHour: number;
  // Userscript sources that sent data in the last day, of all of them.
  userscriptsLastDay: number;
  userscripts: number;
  // The stalest tracker and how old its stalest source's data is.
  stalest: { tracker: Tracker; ageMs: number } | null;
}

// The figures for the short, summary form of the sync tile.
export function syncStats(rows: SyncRow[]): SyncStats {
  const userscripts = rows.flatMap((r) => r.sources.filter((s) => s.source === "userscript"));
  let stalest: SyncStats["stalest"] = null;
  for (const r of rows) {
    if (r.oldestAgeMs != null && (!stalest || r.oldestAgeMs > stalest.ageMs)) stalest = { tracker: r.tracker, ageMs: r.oldestAgeMs };
  }
  return {
    active: rows.length,
    outOfDate: rows.filter((r) => r.state === "error" || r.state === "stale").length,
    syncedLastHour: rows.filter((r) => r.newestAgeMs != null && r.newestAgeMs <= HOUR).length,
    userscriptsLastDay: userscripts.filter((s) => s.ageMs != null && s.ageMs <= 24 * HOUR).length,
    userscripts: userscripts.length,
    stalest,
  };
}

// How full a source's bar is: its data's age against the oldest on the
// dashboard, so bars compare across trackers. 0 is just now, 1 the oldest.
export function ageFraction(ageMs: number, maxAgeMs: number): number {
  if (maxAgeMs <= 0) return 0;
  return Math.min(1, Math.max(0, ageMs / maxAgeMs));
}

// A compact age for labels: "45s", "12m", "20h", "3d", "5w", "4mo", "2y".
// Never more than three characters, so 10 and 11 months show as "1y".
export function compactAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d}d`;
  if (d < 60) return `${Math.floor(d / 7)}w`;
  if (d < 300) return `${Math.floor(d / 30)}mo`;
  return `${Math.max(1, Math.floor(d / 365))}y`;
}
