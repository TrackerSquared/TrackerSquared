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

// A custom span. With no end it runs up to now.
export interface CustomRange {
    from: Date;
    to: Date | null;
}

// What the tracker page covers: a quick range ending now, or a custom span.
export type TrackerWindow = QueryRange | CustomRange;

export function isCustomRange(trackerWindow: TrackerWindow): trackerWindow is CustomRange {
    return typeof trackerWindow === "object";
}

// The range the chart actually shows. One without a fixed length falls back
// to a week, as the chart always has.
export function trackerChartRange(range: QueryRange): QueryRange {
    const normalized = normalizeQueryRange(range);
    return RANGE_MS[normalized] != null ? normalized : "1w";
}

/** The chart's window, ending at `now`. */
export function trackerChartWindow(trackerWindow: TrackerWindow, now: Date): { from: Date; to: Date } {
    if (isCustomRange(trackerWindow)) return { from: trackerWindow.from, to: trackerWindow.to ?? now };
    return { from: new Date(now.getTime() - RANGE_MS[trackerChartRange(trackerWindow)]!), to: now };
}
