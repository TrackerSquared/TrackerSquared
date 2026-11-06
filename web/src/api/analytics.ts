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
    formatShareValue,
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

export async function fetchSourceDataPointCounts(
    from?: Date,
    to?: Date
): Promise<SourceBreakdown> {
    try {
        const counts = await Promise.all(
            DATA_SOURCES.map((source) => getDataPointsCount({ source, from, to }))
        );
        const result = calculateSourceBreakdown(
            Object.fromEntries(DATA_SOURCES.map((source, i) => [source, counts[i]]))
        );
        return result;
    } catch (err) {
        console.error("Failed to fetch source datapoint counts", err);
        return calculateSourceBreakdown({});
    }
}
