import type { QueryRange } from "../types/tracker";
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
export function trackerChartRange(range: QueryRange): QueryRange {
    const normalized = normalizeQueryRange(range);
    return RANGE_MS[normalized] != null ? normalized : "1w";
}

/** The chart's window for a range, ending at `now`. */
export function trackerChartWindow(range: QueryRange, now: Date): { from: Date; to: Date } {
    return { from: new Date(now.getTime() - RANGE_MS[trackerChartRange(range)]!), to: now };
}
