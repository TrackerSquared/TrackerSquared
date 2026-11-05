import { useState, useCallback, useMemo } from "react"
import type { Automation } from "../types/automation"
import type { Tracker } from "../types/tracker"
import {
    getAutomations,
    updateAutomation,
    deleteAutomation,
    testAutomation,
} from "../api/automation"
import { getTrackers } from "../api/tracker"

import queryCache from "../utils/cache"
import { useQuery } from "./useQuery"

export function useAutomations() {
    const automationsQuery = useQuery<Automation[]>("automations:all", () => getAutomations())
    // Trackers only label the automations, so the page still works without them.
    const trackersQuery = useQuery<Tracker[]>("trackers:all", () => getTrackers())
    const automations = useMemo(() => automationsQuery.data ?? [], [automationsQuery.data])
    const trackers = useMemo(() => trackersQuery.data ?? [], [trackersQuery.data])
    const setAutomations = automationsQuery.setData
    const [runningActionId, setRunningActionId] = useState<string | null>(null)

    const refetchAutomations = automationsQuery.refetch
    const refetchTrackers = trackersQuery.refetch
    // Throws when the automations can't be loaded, so callers can report it.
    const refetch = useCallback(async (forceRefresh = false) => {
        if (forceRefresh) queryCache.invalidate("trackers")
        const [autoData] = await Promise.all([refetchAutomations(forceRefresh), refetchTrackers(forceRefresh)])
        if (autoData === undefined) throw new Error("Failed to load automations")
    }, [refetchAutomations, refetchTrackers])

    const toggleEnabled = async (id: number, currentEnabled: boolean): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `toggle-${id}`
        setRunningActionId(actionKey)

        // Optimistic update
        setAutomations((prev = []) =>
            prev.map((a) => (a.id === id ? { ...a, is_enabled: !currentEnabled } : a))
        )

        try {
            await updateAutomation(id, { is_enabled: !currentEnabled })
            return { success: true }
        } catch (err) {
            // Revert
            setAutomations((prev = []) =>
                prev.map((a) => (a.id === id ? { ...a, is_enabled: currentEnabled } : a))
            )
            const msg = err instanceof Error ? err.message : "Failed to toggle status"
            return { success: false, message: msg }
        } finally {
            setRunningActionId(null)
        }
    }

    const removeAutomation = async (id: number): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `delete-${id}`
        setRunningActionId(actionKey)
        try {
            await deleteAutomation(id)
            setAutomations((prev = []) => prev.filter((a) => a.id !== id))
            return { success: true }
        } catch (err) {
            const msg = err instanceof Error ? err.message : "Failed to delete automation"
            return { success: false, message: msg }
        } finally {
            setRunningActionId(null)
        }
    }

    const runTest = async (id: number, trackerId?: number): Promise<{ success: boolean; message?: string }> => {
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
        trackers,
        isLoading: automationsQuery.isLoading,
        isRefreshing: automationsQuery.isUpdating,
        error: automationsQuery.error,
        runningActionId,
        refetch,
        toggleEnabled,
        removeAutomation,
        runTest,
        setAutomations,
    }
}
