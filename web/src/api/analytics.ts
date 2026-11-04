import type { SourceBreakdown } from "../types/analytics";
export type { SourceBreakdown };
import { listDataPoints, getDataPointsCount } from "./datapoints";
import { calculateSourceBreakdown } from "../utils/analyticsEngine";
import { DATA_SOURCES } from "../utils/sources";

// Re-export design tokens from theme utility
export { TRACKER_PALETTE, getTrackerColor } from "../utils/theme";

// Re-export calculation engine models from analyticsEngine utility
export {
    calculatePortfolioShares,
    calculateEfficiencyMetrics,
    calculateRatioSafety,
    calculateHeadToHead,
    calculateSourceBreakdown,
} from "../utils/analyticsEngine";

export async function fetchDownsampledFleetHistory(from: Date, to: Date) {
    return listDataPoints({
        resolution: "1d",
        from,
        to,
        limit: 5000,
    });
}

import queryCache from "../utils/cache";

export async function fetchSourceDataPointCounts(
    from?: Date,
    to?: Date,
    forceRefresh = false
): Promise<SourceBreakdown> {
    const cacheKey = `analytics:sync_counts:${from ? from.toISOString() : ''}:${to ? to.toISOString() : ''}`;
    if (!forceRefresh) {
        const cached = queryCache.get<SourceBreakdown>(cacheKey);
        if (cached) return cached;
    }
    try {
        const counts = await Promise.all(
            DATA_SOURCES.map((source) => getDataPointsCount({ source, from, to }, forceRefresh))
        );
        const result = calculateSourceBreakdown(
            Object.fromEntries(DATA_SOURCES.map((source, i) => [source, counts[i]]))
        );
        queryCache.set(cacheKey, result, 180_000);
        return result;
    } catch (err) {
        console.error("Failed to fetch source datapoint counts", err);
        return calculateSourceBreakdown({});
    }
}
