import { useState, useCallback, useMemo } from "react"
import { useQuery } from "./useQuery"
import type { Automation } from "../types/automation"
import {
    getTrackerAutomations,
    updateAutomation,
    unlinkTrackerFromAutomation,
    testAutomation,
} from "../api/automation"

export function useTrackerAutomations(trackerId: number) {
    const query = useQuery<Automation[]>(
        `tracker_automations:${trackerId}`,
        () => getTrackerAutomations(trackerId),
        { enabled: !Number.isNaN(trackerId) }
    )
    const automations = useMemo(() => query.data ?? [], [query.data])
    const setAutomations = query.setData
    const [runningActionId, setRunningActionId] = useState<string | null>(null)

    const refetchQuery = query.refetch
    const refetch = useCallback(() => {
        refetchQuery(true)
    }, [refetchQuery])

    const toggleEnabled = async (id: number, currentEnabled: boolean): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `toggle-${id}`
        setRunningActionId(actionKey)

        setAutomations((prev = []) =>
            prev.map((a) => (a.id === id ? { ...a, is_enabled: !currentEnabled } : a))
        )

        try {
            await updateAutomation(id, { is_enabled: !currentEnabled })
            return { success: true }
        } catch (err) {
            setAutomations((prev = []) =>
                prev.map((a) => (a.id === id ? { ...a, is_enabled: currentEnabled } : a))
            )
            const msg = err instanceof Error ? err.message : "Failed to toggle status"
            return { success: false, message: msg }
        } finally {
            setRunningActionId(null)
        }
    }

    const unlink = async (id: number): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `unlink-${id}`
        setRunningActionId(actionKey)
        try {
            await unlinkTrackerFromAutomation(id, trackerId)
            setAutomations((prev = []) => prev.filter((a) => a.id !== id))
            return { success: true }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Failed to unlink automation"
            return { success: false, message: msg }
        } finally {
            setRunningActionId(null)
        }
    }

    const runTest = async (id: number): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `test-${id}`
        setRunningActionId(actionKey)
        try {
            await testAutomation(id, trackerId)
            return { success: true }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Test execution failed"
            return { success: false, message: msg }
        } finally {
            setRunningActionId(null)
        }
    }

    return {
        automations,
        // Also true while reloading, so the refresh button shows it.
        isLoading: query.isLoading || query.isUpdating,
        error: query.error,
        runningActionId,
        refetch,
        toggleEnabled,
        unlink,
        runTest,
        setAutomations,
    }
}
