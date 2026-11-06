import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { QueryRange, Source, Tracker, TrackerStats, TrackerWithStats } from "../types/tracker"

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
    const queryClient = useQueryClient()
    const {
        data,
        isLoading,
        isRefetching: isRefreshing,
        error,
        refetch: refetchQuery,
    } = useQuery({
        ...queries.tracker.stats(id, queryRange),
        enabled: !isNaN(id) && id > 0,
        // Until this tracker's own request lands, show what's already known:
        // its row from a list of every tracker's stats for the same range
        // (same shape, so coming from the dashboard paints the page at once),
        // else its data for the last range shown.
        placeholderData: (previous: TrackerWithStats | undefined) =>
            queryClient
                .getQueryData(queries.trackers.withStats({ range: queryRange }).queryKey)
                ?.find((row) => row.tracker.id === id) ?? (previous?.tracker.id === id ? previous : undefined),
    })

    const refetch = useCallback(async () => {
        await refetchQuery()
    }, [refetchQuery])

    return {
        tracker: data?.tracker ?? null,
        stats: data?.stats ?? null,
        customMetrics: data?.custom_metrics ?? {},
        sources: data?.sources ?? [],
        isLoading,
        isRefreshing,
        error,
        refetch,
    }
}
