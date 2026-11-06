import { queryKeys } from "../api/queryKeys"
import { useCallback, useMemo } from "react"
import { useQuery } from "./useQuery"
import type { Automation } from "../types/automation"
import {
    getTrackerAutomations,
    unlinkTrackerFromAutomation,
} from "../api/automation"

export function useTrackerAutomations(trackerId: number) {
    const query = useQuery<Automation[]>(
        queryKeys.tracker.automations(trackerId),
        () => getTrackerAutomations(trackerId),
        { enabled: !Number.isNaN(trackerId) }
    )
    const automations = useMemo(() => query.data ?? [], [query.data])
    const setAutomations = query.setData

    const refetchQuery = query.refetch
    const refetch = useCallback(() => {
        refetchQuery(true)
    }, [refetchQuery])

    // Takes the automation off this tracker; the automation itself is kept.
    const unlink = async (id: number): Promise<{ success: boolean; message?: string }> => {
        try {
            await unlinkTrackerFromAutomation(id, trackerId)
            setAutomations((prev = []) => prev.filter((a) => a.id !== id))
            return { success: true }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Failed to unlink automation"
            return { success: false, message: msg }
        }
    }

    return {
        automations,
        // Also true while reloading, so the refresh button shows it.
        isLoading: query.isLoading || query.isUpdating,
        error: query.error,
        refetch,
        unlink,
        setAutomations,
    }
}
