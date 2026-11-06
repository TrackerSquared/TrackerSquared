import { useCallback } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { QueryRange, Source, Tracker, TrackerStats } from "../types/tracker"

export interface UseTrackerResult {
    tracker: Tracker | null
    stats: TrackerStats | null
    customMetrics: Record<string, unknown>
    sources: Source[]
    isLoading: boolean
    isRefreshing: boolean
    error: Error | null
    refetch: () => Promise<void>
}

// The tracker, its stats and its sources now come from one request
// (GET /trackers/{id}?include_stats=true), so this hook runs a single query.
export const useTracker = (id: number, queryRange: QueryRange = "1w"): UseTrackerResult => {
    const {
        data: queryData,
        isLoading,
        isRefetching: isRefreshing,
        error,
        refetch: refetchQuery,
    } = useQuery({
        ...queries.tracker.stats(id, queryRange),
        enabled: !isNaN(id) && id > 0,
        // A range change keeps showing the last data until the new range lands.
        placeholderData: keepPreviousData,
    })

    // Kept data from a different tracker (navigating between tracker pages)
    // isn't shown; only data for this id, e.g. across a range change or refetch.
    const data = queryData?.tracker.id === id ? queryData : undefined

    const refetch = useCallback(async () => {
        await refetchQuery()
    }, [refetchQuery])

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
