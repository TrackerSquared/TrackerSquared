import { useCallback } from "react"
import { getTrackerWithStats } from "../api/tracker"
import { normalizeQueryRange } from "../utils/ranges"
import type { QueryRange, Source, Tracker, TrackerStats, TrackerWithStats } from "../types/tracker"
import { useQuery } from "./useQuery"

export interface UseTrackerResult {
    tracker: Tracker | null
    stats: TrackerStats | null
    customMetrics: Record<string, unknown>
    sources: Source[]
    isLoading: boolean
    isRefreshing: boolean
    error: Error | null
    refetch: (forceRefresh?: boolean) => Promise<void>
}

// The tracker, its stats and its sources now come from one request
// (GET /trackers/{id}?include_stats=true), so this hook runs a single query.
export const useTracker = (id: number, queryRange: QueryRange = "1w"): UseTrackerResult => {
    const {
        data: queryData,
        isLoading,
        isUpdating: isRefreshing,
        error,
        refetch: refetchQuery,
    } = useQuery<TrackerWithStats>(
        `tracker_stats:${id}:${normalizeQueryRange(queryRange)}`,
        () => getTrackerWithStats(id, { range: queryRange }),
        // Saving or syncing invalidates this entry. Keep showing the last data
        // until the refetch lands, or the page (and any open drawer) unmounts.
        { enabled: !isNaN(id) && id > 0, keepPreviousData: true }
    )

    // Kept data from a different tracker (navigating between tracker pages)
    // isn't shown; only data for this id, e.g. across a range change or refetch.
    const data = queryData?.tracker.id === id ? queryData : undefined

    const refetch = useCallback(
        async (forceRefresh = false) => {
            await refetchQuery(forceRefresh)
        },
        [refetchQuery]
    )

    return {
        tracker: data?.tracker ?? null,
        stats: data?.stats ?? null,
        customMetrics: data?.custom_metrics ?? {},
        sources: data?.sources ?? [],
        // Still loading when only another tracker's kept data is available.
        isLoading: isLoading || (queryData !== undefined && data === undefined),
        isRefreshing,
        error,
        refetch,
    }
}
