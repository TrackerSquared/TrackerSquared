import { queryKeys } from "../api/queryKeys"
import { useCallback } from "react"
import { useQuery } from "./useQuery"
import { getTrackerQui, saveTrackerQui, deleteTrackerQui } from "../api/qui"
import type { QuiTracker, QuiSyncMetric } from "../types/qui"

export interface UseTrackerQuiResult {
    quiTracker: QuiTracker | null
    isLoading: boolean
    error: Error | null
    saveQui: (data: { tracker_urls: string[]; sync_metrics: QuiSyncMetric[] }) => Promise<{ success: boolean; message?: string }>
    unlinkQui: () => Promise<{ success: boolean; message?: string }>
    refetch: () => void
}

export function useTrackerQui(trackerId: number): UseTrackerQuiResult {
    // useQuery treats a cached null as a miss, so wrap the result.
    const query = useQuery<{ quiTracker: QuiTracker | null }>(
        queryKeys.tracker.qui(trackerId),
        async () => ({ quiTracker: await getTrackerQui(trackerId) }),
        { enabled: !Number.isNaN(trackerId) }
    )
    const quiTracker = query.data?.quiTracker ?? null
    const setData = query.setData
    const refetchQuery = query.refetch
    const refetch = useCallback(() => {
        refetchQuery(true)
    }, [refetchQuery])

    const saveQui = useCallback(
        async (data: { tracker_urls: string[]; sync_metrics: QuiSyncMetric[] }): Promise<{ success: boolean; message?: string }> => {
            try {
                const payload: QuiTracker = {
                    tracker_id: trackerId,
                    tracker_urls: data.tracker_urls,
                    sync_metrics: data.sync_metrics,
                }
                await saveTrackerQui(trackerId, payload)
                setData({ quiTracker: payload })
                return { success: true }
            } catch (err) {
                console.error("Failed to save qui settings", err)
                return {
                    success: false,
                    message: err instanceof Error ? err.message : "Failed to save qui settings",
                }
            }
        },
        [trackerId, setData]
    )

    const unlinkQui = useCallback(async (): Promise<{ success: boolean; message?: string }> => {
        try {
            await deleteTrackerQui(trackerId)
            setData({ quiTracker: null })
            return { success: true }
        } catch (err) {
            console.error("Failed to unlink qui", err)
            return {
                success: false,
                message: err instanceof Error ? err.message : "Failed to unlink qui",
            }
        }
    }, [trackerId, setData])

    return {
        quiTracker,
        isLoading: query.isLoading,
        error: query.error,
        saveQui,
        unlinkQui,
        refetch,
    }
}
