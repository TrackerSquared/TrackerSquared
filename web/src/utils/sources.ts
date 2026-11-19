import type { DataPointSource, DataSource, Source, SourceStatus } from "../types/tracker";

// Display order for sources everywhere in the UI.
export const DATA_SOURCES: readonly DataSource[] = ["api", "qui", "userscript"];

export const SOURCE_LABELS: Record<DataPointSource, string> = {
    api: "API",
    qui: "qui",
    userscript: "Userscript",
    aggregated: "Aggregated",
};

// Classes per source, in the source's own colour (--source-* in
// themes/tokens.css). Full literal strings so Tailwind can find them.
export const SOURCE_BADGE_CLASSES: Record<DataPointSource, string> = {
    api: "tone-source-api bg-tone-soft text-tone-fg border-tone-line",
    qui: "tone-source-qui bg-tone-soft text-tone-fg border-tone-line",
    userscript: "tone-source-userscript bg-tone-soft text-tone-fg border-tone-line",
    aggregated: "bg-muted text-fg-muted border-line-strong",
};

export const SOURCE_FILL_CLASSES: Record<DataSource, string> = {
    api: "tone-source-api bg-tone",
    qui: "tone-source-qui bg-tone",
    userscript: "tone-source-userscript bg-tone",
};

export function isDataSource(value: string | null | undefined): value is DataSource {
    return DATA_SOURCES.includes(value as DataSource);
}

// Data points are unique per (tracker, timestamp, source), so all three are
// needed to identify a row.
export function datapointKey(dp: { tracker_slug: string; timestamp: Date; source: DataPointSource }): string {
    return `${dp.tracker_slug}_${dp.source}_${dp.timestamp.getTime()}`;
}

export function isSameDatapoint(
    a: { tracker_slug: string; timestamp: Date; source: DataPointSource },
    b: { tracker_slug: string; timestamp: Date; source: DataPointSource }
): boolean {
    return datapointKey(a) === datapointKey(b);
}

// When a tracker last sent data from any source, or null if none has yet.
export function newestSync(sources: Source[]): Date | null {
    let newest: Date | null = null;
    for (const s of sources) {
        if (s.last_sync && (!newest || s.last_sync > newest)) newest = s.last_sync;
    }
    return newest;
}

// A tracker's overall health for lists: its most severe source status, or
// "none" when it's active but has no sources. Paused trackers have no health,
// since they never sync and shouldn't raise warnings.
export type TrackerHealth = SourceStatus | "none";

// Higher is more severe. "none" sits below error: nothing has failed, but the
// tracker isn't collecting data either.
const HEALTH_SEVERITY: Record<TrackerHealth, number> = {
    stale: 4,
    error: 3,
    none: 2,
    new: 1,
    ok: 0,
};

export const TRACKER_HEALTH_VALUES: readonly TrackerHealth[] = ["stale", "error", "none", "new", "ok"];

export function isTrackerHealth(value: string | null | undefined): value is TrackerHealth {
    return TRACKER_HEALTH_VALUES.includes(value as TrackerHealth);
}

export function worstSourceStatus(sources: Source[]): SourceStatus | null {
    let worst: SourceStatus | null = null;
    for (const { status } of sources) {
        if (worst === null || HEALTH_SEVERITY[status] > HEALTH_SEVERITY[worst]) worst = status;
    }
    return worst;
}

export function trackerHealth(isActive: boolean, sources: Source[]): TrackerHealth | null {
    if (!isActive) return null;
    return worstSourceStatus(sources) ?? "none";
}

// Sort key for "most severe first": paused trackers (null) sort last.
export function healthSeverity(health: TrackerHealth | null): number {
    return health === null ? -1 : HEALTH_SEVERITY[health];
}

// Whether a tracker belongs under a health filter. Problem states match if any
// source is in that state, so a tracker with one stale and one failing source
// shows under both. "ok" means every source is OK, "none" means no sources,
// and "attention" means any source is stale or failing.
export function matchesHealth(isActive: boolean, sources: Source[], filter: TrackerHealth | "attention"): boolean {
    if (!isActive) return false;
    if (filter === "none") return sources.length === 0;
    if (filter === "ok") return sources.length > 0 && sources.every((s) => s.status === "ok");
    if (filter === "attention") return sources.some((s) => s.status === "stale" || s.status === "error");
    return sources.some((s) => s.status === filter);
}

// "3 days", "4 hours", "25 minutes": the largest whole unit, for warning text.
export function describeDuration(seconds: number): string {
    const units: [number, string][] = [
        [86400, "day"],
        [3600, "hour"],
        [60, "minute"],
    ];
    for (const [size, name] of units) {
        if (seconds >= size) {
            const n = Math.floor(seconds / size);
            return `${n} ${name}${n === 1 ? "" : "s"}`;
        }
    }
    return "less than a minute";
}

export interface SourceProblem {
    source: DataSource;
    status: Extract<SourceStatus, "stale" | "error">;
    // e.g. "no data for 3 days (expected every hour)"
    message: string;
    // e.g. "qui stale · 3 days", for compact lists
    shortMessage: string;
}

// The sources of an active tracker that need attention, worst first, with a
// plain-language reason. Paused trackers never have problems.
export function sourceProblems(isActive: boolean, sources: Source[], now: number = Date.now()): SourceProblem[] {
    if (!isActive) return [];
    const problems: SourceProblem[] = [];
    for (const s of sources) {
        if (s.status !== "stale" && s.status !== "error") continue;
        let message: string;
        let shortMessage: string;
        if (s.status === "error") {
            message = "the last sync failed";
            shortMessage = `${SOURCE_LABELS[s.source]} failing`;
        } else {
            const age = s.last_sync ? describeDuration((now - s.last_sync.getTime()) / 1000) : null;
            message = age ? `no data for ${age}` : "no data received yet";
            shortMessage = `${SOURCE_LABELS[s.source]} stale${age ? ` · ${age}` : ""}`;
            // Only api and qui are polled on their frequency; userscript data
            // arrives whenever the user browses the tracker.
            if (s.source !== "userscript") {
                // "every hour" rather than "every 1 hour"
                message += ` (expected every ${describeDuration(s.frequency).replace(/^1 /, "")})`;
            }
        }
        problems.push({ source: s.source, status: s.status, message, shortMessage });
    }
    return problems.sort((a, b) => HEALTH_SEVERITY[b.status] - HEALTH_SEVERITY[a.status]);
}
