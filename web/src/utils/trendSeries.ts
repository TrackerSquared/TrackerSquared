import type { QueryRange, Stats, TrackerDataPoint } from "../types/tracker";
import type { HistoryUnit } from "../components/tracker/historyMetrics";
import { calculateEffectiveBuffer } from "./bonusConversion.ts";
import { bufferOf, type BufferContext } from "./buffer.ts";

// The metrics the Trends tab charts. "buffer" includes bonus points when the
// combine setting is on, with "raw_buffer" then offered for the plain figure.
export type TrendMetricKey =
    | "upload"
    | "download"
    | "buffer"
    | "raw_buffer"
    | "ratio"
    | "seedsize"
    | "seeding"
    | "bonus_points"
    | "tokens"
    | "uploads"
    | "snatched"
    | "average_seedtime";

// How one fleet-wide figure is made from each tracker's value: added up,
// as upload over download, or averaged.
export type FleetAggregate = "sum" | "ratio" | "mean";

export interface TrendMetric {
    key: TrendMetricKey;
    label: string;
    unit: HistoryUnit;
    fleet: FleetAggregate;
}

export const TREND_METRICS: Record<TrendMetricKey, TrendMetric> = {
    upload: { key: "upload", label: "Upload", unit: "bytes", fleet: "sum" },
    download: { key: "download", label: "Download", unit: "bytes", fleet: "sum" },
    buffer: { key: "buffer", label: "Buffer", unit: "bytes", fleet: "sum" },
    raw_buffer: { key: "raw_buffer", label: "Raw Buffer", unit: "bytes", fleet: "sum" },
    ratio: { key: "ratio", label: "Ratio", unit: "ratio", fleet: "ratio" },
    seedsize: { key: "seedsize", label: "Seed Size", unit: "bytes", fleet: "sum" },
    seeding: { key: "seeding", label: "Torrents", unit: "count", fleet: "sum" },
    bonus_points: { key: "bonus_points", label: "Bonus Points", unit: "points", fleet: "sum" },
    tokens: { key: "tokens", label: "Tokens", unit: "count", fleet: "sum" },
    uploads: { key: "uploads", label: "Uploads", unit: "count", fleet: "sum" },
    snatched: { key: "snatched", label: "Snatched", unit: "count", fleet: "sum" },
    average_seedtime: { key: "average_seedtime", label: "Avg Seedtime", unit: "duration", fleet: "mean" },
};

export type TrendResolution = "1h" | "6h" | "1d" | "1w" | "1m";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

// The bucket size for a range: fine enough to show a shape, coarse enough to
// keep the number of points sensible. A custom range is sized by its span.
export function trendResolution(range: QueryRange, from?: Date, to?: Date): TrendResolution {
    if (from) {
        const days = ((to ?? new Date()).getTime() - from.getTime()) / DAY_MS;
        if (days <= 2) return "1h";
        if (days <= 14) return "6h";
        if (days <= 90) return "1d";
        if (days <= 730) return "1w";
        return "1m";
    }
    switch (range) {
        case "1d":
        case "24h":
            return "1h";
        case "1w":
        case "7d":
            return "6h";
        case "1M":
        case "1m":
        case "30d":
            return "1d";
        default:
            return "1w";
    }
}

// The start of the bucket a time falls in, in UTC like the server's
// downsampling. Weeks start on Monday.
export function bucketStart(ms: number, resolution: TrendResolution): number {
    switch (resolution) {
        case "1h":
            return Math.floor(ms / HOUR_MS) * HOUR_MS;
        case "6h":
            return Math.floor(ms / (6 * HOUR_MS)) * 6 * HOUR_MS;
        case "1d":
            return Math.floor(ms / DAY_MS) * DAY_MS;
        case "1w": {
            const day = Math.floor(ms / DAY_MS) * DAY_MS;
            const weekday = (new Date(day).getUTCDay() + 6) % 7;
            return day - weekday * DAY_MS;
        }
        case "1m": {
            const d = new Date(ms);
            return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
        }
    }
}

type Known = Required<{ [K in keyof Stats]: number | null }>;

const EMPTY: Known = {
    upload: null,
    download: null,
    bonus_points: null,
    seeding: null,
    seedsize: null,
    uploads: null,
    snatched: null,
    tokens: null,
    required_ratio: null,
    average_seedtime: null,
};

// The datapoint fields a metric is worked out from.
const SOURCE_FIELDS: Record<TrendMetricKey, (keyof Stats)[]> = {
    upload: ["upload"],
    download: ["download"],
    buffer: ["upload", "download", "bonus_points"],
    raw_buffer: ["upload", "download"],
    ratio: ["upload", "download"],
    seedsize: ["seedsize"],
    seeding: ["seeding"],
    bonus_points: ["bonus_points"],
    tokens: ["tokens"],
    uploads: ["uploads"],
    snatched: ["snatched"],
    average_seedtime: ["average_seedtime"],
};

function merge(known: Known, p: Partial<Stats>): Known {
    const next = { ...known };
    for (const key of Object.keys(EMPTY) as (keyof Stats)[]) {
        const v = p[key];
        if (v != null) next[key] = v;
    }
    return next;
}

export interface TrendOptions {
    combineBonusAndBuffer: boolean;
    // Each tracker's buffer ratio and bonus-to-upload conversion (see
    // bufferContexts); a tracker missing from it is worked out at 1.0.
    contexts?: Map<string, BufferContext>;
}

// One tracker's value of a metric from what's known of it, or null.
export function trackerValue(known: Known, metric: TrendMetricKey, ctx: BufferContext, combine: boolean): number | null {
    const { upload, download } = known;
    switch (metric) {
        case "raw_buffer":
            return bufferOf(upload, download, ctx.bufferRatio);
        case "buffer": {
            const raw = bufferOf(upload, download, ctx.bufferRatio);
            if (raw == null || !combine) return raw;
            return calculateEffectiveBuffer(raw, known.bonus_points, ctx.conversion, ctx.bufferRatio, { upload, download });
        }
        case "ratio":
            return upload == null || download == null || download <= 0 ? null : upload / download;
        default:
            return known[metric];
    }
}

export interface TrendTrackerValue {
    // The tracker's value at the end of the bucket. Null when it hasn't
    // reported this metric in the bucket; charts bridge the gap between
    // readings rather than inventing a value.
    value: number | null;
    // The tracker's change in this bucket. For totals, a change reported
    // after a gap is spread evenly across the buckets since the previous
    // reading, so a tracker that reports every few days doesn't show one
    // spike; those buckets are marked estimated. Null when unknown, e.g.
    // after the tracker's latest reading.
    change: number | null;
    estimated: boolean;
}

export interface TrendBucket {
    timestamp: number;
    // Fleet figure using each tracker's latest known value, so a quiet
    // tracker doesn't make the total dip. Null when no tracker has a value.
    fleet: number | null;
    // Change in the fleet figure in this bucket. For totals it's the sum of
    // the trackers' changes, spread ones included, so a tracker's first
    // appearance isn't a spike.
    fleetChange: number | null;
    trackers: Map<string, TrendTrackerValue>;
    // Trackers whose value in the fleet figure is carried from an earlier bucket.
    carried: string[];
    // Trackers whose change in this bucket is spread from a later reading.
    estimated: string[];
}

export interface TrendSeries {
    buckets: TrendBucket[];
    // Requested trackers with no value for the metric anywhere in the range.
    notReporting: string[];
    // How many buckets each tracker reported this metric in, of buckets.length.
    coverage: Map<string, number>;
}

function aggregate(values: { id: string; known: Known; value: number }[], how: FleetAggregate): number | null {
    if (values.length === 0) return null;
    switch (how) {
        case "sum":
            return values.reduce((s, v) => s + v.value, 0);
        case "mean":
            return values.reduce((s, v) => s + v.value, 0) / values.length;
        case "ratio": {
            const up = values.reduce((s, v) => s + (v.known.upload ?? 0), 0);
            const down = values.reduce((s, v) => s + (v.known.download ?? 0), 0);
            return down > 0 ? up / down : null;
        }
    }
}

// The start of the bucket after `start`.
function nextBucket(start: number, resolution: TrendResolution): number {
    switch (resolution) {
        case "1h":
            return start + HOUR_MS;
        case "6h":
            return start + 6 * HOUR_MS;
        case "1d":
            return start + DAY_MS;
        case "1w":
            return start + 7 * DAY_MS;
        case "1m":
            return bucketStart(start + 32 * DAY_MS, resolution);
    }
}

// Buckets the points and works out, per bucket, each tracker's value and
// change and the fleet figure. Every bucket from the first point to the last
// is included, so the time axis has no holes. `baseline` holds each
// tracker's values when the range began, so the first change is real.
export function buildTrendSeries(
    points: TrackerDataPoint[],
    trackerSlugs: string[],
    metric: TrendMetricKey,
    resolution: TrendResolution,
    baseline: Map<string, Partial<Stats>>,
    { combineBonusAndBuffer, contexts = new Map() }: TrendOptions
): TrendSeries {
    const wanted = new Set(trackerSlugs);
    const def = TREND_METRICS[metric];
    const fields = SOURCE_FIELDS[metric];
    const valueOf = (id: string, known: Known) =>
        trackerValue(known, metric, contexts.get(id) ?? { bufferRatio: 1 }, combineBonusAndBuffer);
    // Changes in a total can be shared out over time; a ratio or an
    // average can't, so those keep the change where it was seen.
    const spread = def.fleet === "sum";

    const state = new Map<string, Known>();
    for (const [id, b] of baseline) if (wanted.has(id)) state.set(id, merge(EMPTY, b));

    const grouped = new Map<number, TrackerDataPoint[]>();
    for (const p of [...points].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())) {
        if (!wanted.has(p.tracker_slug)) continue;
        const key = bucketStart(p.timestamp.getTime(), resolution);
        const list = grouped.get(key);
        if (list) list.push(p);
        else grouped.set(key, [p]);
    }
    const coverage = new Map(trackerSlugs.map((id) => [id, 0]));
    if (grouped.size === 0) return { buckets: [], notReporting: [...trackerSlugs], coverage };

    const starts = [...grouped.keys()];
    const first = Math.min(...starts);
    const last = Math.max(...starts);

    const seen = new Set<string>();
    for (const [id, known] of state) if (valueOf(id, known) != null) seen.add(id);
    // Index of the bucket each tracker last reported in; -1 is the baseline.
    const lastReport = new Map<string, number>();
    for (const id of state.keys()) lastReport.set(id, -1);

    const buckets: TrendBucket[] = [];

    for (let timestamp = first, i = 0; timestamp <= last; timestamp = nextBucket(timestamp, resolution), i++) {
        const before = new Map(state);
        const reported = new Set<string>();
        for (const p of grouped.get(timestamp) ?? []) {
            state.set(p.tracker_slug, merge(state.get(p.tracker_slug) ?? EMPTY, p));
            if (fields.some((f) => p[f] != null)) reported.add(p.tracker_slug);
        }

        const trackers = new Map<string, TrendTrackerValue>();
        const current: { id: string; known: Known; value: number }[] = [];
        const previous: { id: string; known: Known; value: number }[] = [];
        const carried: string[] = [];

        for (const id of trackerSlugs) {
            const known = state.get(id);
            const now = known ? valueOf(id, known) : null;
            const prevKnown = before.get(id);
            const prev = prevKnown ? valueOf(id, prevKnown) : null;
            const didReport = reported.has(id) && now != null;
            let change: number | null = null;
            if (now != null) {
                seen.add(id);
                current.push({ id, known: known!, value: now });
                if (!didReport) carried.push(id);
                if (prev != null) previous.push({ id, known: prevKnown!, value: prev });
            }
            if (didReport) {
                coverage.set(id, coverage.get(id)! + 1);
                if (prev != null) change = now! - prev;
            }
            trackers.set(id, { value: didReport ? now : null, change, estimated: false });

            // Share a change out over the buckets since the last reading.
            if (didReport && change != null && spread && lastReport.has(id)) {
                const from = lastReport.get(id)! + 1;
                const share = change / (i - from + 1);
                for (let j = from; j < i; j++) {
                    buckets[j].trackers.set(id, { ...buckets[j].trackers.get(id)!, change: share, estimated: true });
                }
                trackers.set(id, { value: now, change: share, estimated: i > from });
            }
            if (didReport) lastReport.set(id, i);
        }

        buckets.push({ timestamp, fleet: aggregate(current, def.fleet), fleetChange: null, trackers, carried, estimated: [] });

        if (!spread) {
            const prevFleet = aggregate(previous, def.fleet);
            const nowFleet = aggregate(current.filter((c) => previous.some((p) => p.id === c.id)), def.fleet);
            buckets[i].fleetChange = prevFleet != null && nowFleet != null ? nowFleet - prevFleet : null;
        }
    }

    // Fleet change for totals: the sum of the (possibly spread) changes.
    if (spread) {
        for (const b of buckets) {
            let sum = 0;
            let any = false;
            for (const [id, v] of b.trackers) {
                if (v.change == null) continue;
                sum += v.change;
                any = true;
                if (v.estimated) b.estimated.push(id);
            }
            b.fleetChange = any ? sum : null;
        }
    }

    return { buckets, notReporting: trackerSlugs.filter((id) => !seen.has(id)), coverage };
}
