import { useCallback } from "react"
import type { Resolution, TrackerDataPoint } from "../types/tracker"
import { getTrackerData } from "../api/tracker"
import { useQuery } from "./useQuery"

export interface UseTrackerDataResult {
    data: TrackerDataPoint[]
    isLoading: boolean
    error: Error | null
    refetch: (forceRefresh?: boolean) => Promise<void>
}

export const useTrackerData = (
    id: number,
    from: Date,
    to: Date,
    resolution: Resolution = "auto"
): UseTrackerDataResult => {
    const fromIso = from.toISOString()
    const toIso = to.toISOString()
    const cacheKey = `tracker_data:${id}:${JSON.stringify({ resolution, from: fromIso, to: toIso })}`

    const {
        data = [],
        isLoading,
        error,
        refetch: queryRefetch,
    } = useQuery<TrackerDataPoint[]>(
        cacheKey,
        () =>
            getTrackerData(id, {
                resolution,
                from: new Date(fromIso),
                to: new Date(toIso),
            }),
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
