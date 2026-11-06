import { useCallback } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { QueryRange, Resolution, TrackerDataPoint } from "../types/tracker"

export interface UseTrackerDataResult {
    data: TrackerDataPoint[]
    isLoading: boolean
    // Showing another range's chart while this range loads.
    isShowingPreviousRange: boolean
    error: Error | null
    refetch: () => Promise<void>
}

export const useTrackerData = (
    id: number,
    range: QueryRange,
    resolution: Resolution = "auto"
): UseTrackerDataResult => {
    const {
        data = [],
        isLoading,
        isPlaceholderData,
        error,
        refetch: queryRefetch,
    } = useQuery({
        ...queries.tracker.data(id, range, resolution),
        enabled: !isNaN(id) && id > 0,
        // A new range keeps this tracker's last chart up until it lands. Another
        // tracker's chart is never shown.
        placeholderData: (previous, previousQuery) =>
            previousQuery?.queryKey[1] === id ? previous : undefined,
    })

    const refetch = useCallback(async () => {
        await queryRefetch()
    }, [queryRefetch])

    return { data, isLoading, isShowingPreviousRange: isPlaceholderData, error, refetch }
}
