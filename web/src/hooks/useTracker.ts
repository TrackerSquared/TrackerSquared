import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { Source, Tracker, TrackerStats, TrackerWithStats } from "../types/tracker"
import { isCustomRange, type TrackerWindow } from "../utils/trackerChart"

export interface UseTrackerResult {
    tracker: Tracker | null
    stats: TrackerStats | null
    customMetrics: Record<string, unknown>
    sources: Source[]
    isLoading: boolean
    isRefreshing: boolean
    // Showing another range's figures while this range loads.
    isShowingPreviousRange: boolean
    error: Error | null
    refetch: () => Promise<void>
}

// The tracker, its stats and its sources now come from one request
// (GET /trackers/{slug}?include_stats=true), so this hook runs a single query.
export const useTracker = (slug: string, trackerWindow: TrackerWindow = "1w"): UseTrackerResult => {
    const queryClient = useQueryClient()
    // This tracker's row from a list of every tracker's stats for the same
    // range: the same shape as its own request, so coming from the dashboard
    // paints the page at once. No list covers a custom range.
    const listRow = isCustomRange(trackerWindow)
        ? undefined
        : queryClient
            .getQueryData(queries.trackers.withStats({ range: trackerWindow }).queryKey)
            ?.find((row) => row.tracker.slug === slug)
    const {
        data,
        isLoading,
        isPlaceholderData,
        isRefetching: isRefreshing,
        error,
        refetch: refetchQuery,
    } = useQuery({
        ...queries.tracker.stats(slug, trackerWindow),
        enabled: slug !== "",
        // Until this tracker's own request lands, show what's already known:
        // its list row, else its data for the last range shown.
        placeholderData: (previous: TrackerWithStats | undefined) =>
            listRow ?? (previous?.tracker.slug === slug ? previous : undefined),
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
        isShowingPreviousRange: isPlaceholderData && data !== listRow,
        error,
        refetch,
    }
}
