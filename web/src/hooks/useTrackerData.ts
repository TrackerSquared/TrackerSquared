import { useCallback } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { Resolution, TrackerDataPoint } from "../types/tracker"
import type { TrackerWindow } from "../utils/trackerChart"

export interface UseTrackerDataResult {
    data: TrackerDataPoint[]
    isLoading: boolean
    // Showing another range's chart while this range loads.
    isShowingPreviousRange: boolean
    error: Error | null
    refetch: () => Promise<void>
}

export const useTrackerData = (
    slug: string,
    trackerWindow: TrackerWindow,
    resolution: Resolution = "auto"
): UseTrackerDataResult => {
    const {
        data = [],
        isLoading,
        isPlaceholderData,
        error,
        refetch: queryRefetch,
    } = useQuery({
        ...queries.tracker.data(slug, trackerWindow, resolution),
        enabled: slug !== "",
        // A new range keeps this tracker's last chart up until it lands. Another
        // tracker's chart is never shown.
        placeholderData: (previous, previousQuery) =>
            previousQuery?.queryKey[1] === slug ? previous : undefined,
    })

    const refetch = useCallback(async () => {
        await queryRefetch()
    }, [queryRefetch])

    return { data, isLoading, isShowingPreviousRange: isPlaceholderData, error, refetch }
}
