import { queryKeys } from "../api/queryKeys"
import { useCallback } from "react"
import type { QueryRange, Resolution, TrackerDataPoint } from "../types/tracker"
import { getTrackerData } from "../api/tracker"
import { trackerChartWindow } from "../utils/trackerChart"
import { useQuery } from "./useQuery"

export interface UseTrackerDataResult {
    data: TrackerDataPoint[]
    isLoading: boolean
    error: Error | null
    refetch: (forceRefresh?: boolean) => Promise<void>
}

export const useTrackerData = (
    id: number,
    range: QueryRange,
    resolution: Resolution = "auto"
): UseTrackerDataResult => {
    const {
        data = [],
        isLoading,
        error,
        refetch: queryRefetch,
    } = useQuery<TrackerDataPoint[]>(
        queryKeys.tracker.data(id, range, resolution),
        // The window ends when the fetch runs, so a refetch moves it up to now.
        () => getTrackerData(id, { resolution, ...trackerChartWindow(range, new Date()) }),
        { enabled: !isNaN(id) && id > 0 }
    )

    const refetch = useCallback(
        async (forceRefresh = false) => {
            await queryRefetch(forceRefresh)
        },
        [queryRefetch]
    )

    return { data, isLoading, error, refetch }
}
