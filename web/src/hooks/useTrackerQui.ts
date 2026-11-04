import { useCallback, useEffect, useState } from "react"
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
    const isInvalidId = Number.isNaN(trackerId)
    const [quiTracker, setQuiTracker] = useState<QuiTracker | null>(null)
    const [isLoading, setIsLoading] = useState(!isInvalidId)
    const [error, setError] = useState<Error | null>(null)
    const [reloadCounter, setReloadCounter] = useState(0)

    const refetch = useCallback(() => {
        setIsLoading(true)
        setError(null)
        setReloadCounter((c) => c + 1)
    }, [])

    useEffect(() => {
        if (Number.isNaN(trackerId)) return

        let ignore = false

        getTrackerQui(trackerId)
            .then((data) => {
                if (!ignore) {
                    setQuiTracker(data)
                    setError(null)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load qui settings for tracker", err)
                    setError(err instanceof Error ? err : new Error(String(err)))
                }
            })
            .finally(() => {
                if (!ignore) {
                    setIsLoading(false)
                }
            })

        return () => {
            ignore = true
        }
    }, [trackerId, reloadCounter])

    const saveQui = useCallback(
        async (data: { tracker_urls: string[]; sync_metrics: QuiSyncMetric[] }): Promise<{ success: boolean; message?: string }> => {
            try {
                const payload: QuiTracker = {
                    tracker_id: trackerId,
                    tracker_urls: data.tracker_urls,
                    sync_metrics: data.sync_metrics,
                }
                await saveTrackerQui(trackerId, payload)
                setQuiTracker(payload)
                return { success: true }
            } catch (err) {
                console.error("Failed to save qui settings", err)
                return {
                    success: false,
                    message: err instanceof Error ? err.message : "Failed to save qui settings",
                }
            }
        },
        [trackerId]
    )

    const unlinkQui = useCallback(async (): Promise<{ success: boolean; message?: string }> => {
        try {
            await deleteTrackerQui(trackerId)
            setQuiTracker(null)
            return { success: true }
        } catch (err) {
            console.error("Failed to unlink qui", err)
            return {
                success: false,
                message: err instanceof Error ? err.message : "Failed to unlink qui",
            }
        }
    }, [trackerId])

    return {
        quiTracker,
        isLoading,
        error,
        saveQui,
        unlinkQui,
        refetch,
    }
}
