import { useCallback } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queries } from "../api/queries"
import { saveTrackerQui, deleteTrackerQui } from "../api/qui"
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
    const queryClient = useQueryClient()
    const query = useQuery({ ...queries.tracker.qui(trackerId), enabled: !Number.isNaN(trackerId) })
    const quiTracker = query.data ?? null
    const setData = useCallback(
        (next: QuiTracker | null) => queryClient.setQueryData(queries.tracker.qui(trackerId).queryKey, next),
        [queryClient, trackerId]
    )
    const refetchQuery = query.refetch
    const refetch = useCallback(() => {
        refetchQuery()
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
                setData(payload)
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
            setData(null)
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
