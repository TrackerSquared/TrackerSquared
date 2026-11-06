import type { QueryRange, Resolution } from "../types/tracker";
import { normalizeQueryRange } from "./ranges.ts";

const HOUR_MS = 3600_000;

// How far back each tracker chart range reaches from now.
const RANGE_MS: Partial<Record<QueryRange, number>> = {
    "1h": HOUR_MS,
    "6h": 6 * HOUR_MS,
    "1d": 24 * HOUR_MS,
    "1w": 7 * 24 * HOUR_MS,
    "1M": 30 * 24 * HOUR_MS,
};

// The range the chart actually shows. One without a fixed length falls back
// to a week, as the chart always has.
function chartRange(range: QueryRange): QueryRange {
    const normalized = normalizeQueryRange(range);
    return RANGE_MS[normalized] != null ? normalized : "1w";
}

/**
 * The cache key for a tracker's chart. It names the range rather than its
 * timestamps, so revisiting the page reuses the last chart while it refreshes.
 */
export function trackerDataKey(id: number, range: QueryRange, resolution: Resolution = "auto"): string {
    return `tracker_data:${id}:${chartRange(range)}:${resolution}`;
}

/** The chart's window for a range, ending at `now`. */
export function trackerChartWindow(range: QueryRange, now: Date): { from: Date; to: Date } {
    return { from: new Date(now.getTime() - RANGE_MS[chartRange(range)]!), to: now };
}
