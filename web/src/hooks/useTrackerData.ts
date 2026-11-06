import { useCallback } from "react"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"
import type { QueryRange, Resolution, TrackerDataPoint } from "../types/tracker"

export interface UseTrackerDataResult {
    data: TrackerDataPoint[]
    isLoading: boolean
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
        error,
        refetch: queryRefetch,
    } = useQuery({ ...queries.tracker.data(id, range, resolution), enabled: !isNaN(id) && id > 0 })

    const refetch = useCallback(async () => {
        await queryRefetch()
    }, [queryRefetch])

    return { data, isLoading, error, refetch }
}
