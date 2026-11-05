import { useState, useEffect, useCallback } from "react"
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

export function useAutomations() {
    const [automations, setAutomations] = useState<Automation[]>(() => {
        return queryCache.get<Automation[]>("automations:all") || []
    })
    const [trackers, setTrackers] = useState<Tracker[]>(() => {
        return queryCache.get<Tracker[]>("trackers:all") || []
    })
    const [isLoading, setIsLoading] = useState(() => {
        return !queryCache.has("automations:all")
    })
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [error, setError] = useState<Error | null>(null)
    const [runningActionId, setRunningActionId] = useState<string | null>(null)

    const refetch = useCallback(async (forceRefresh = false) => {
        if (forceRefresh) {
            setIsRefreshing(true)
            queryCache.invalidatePrefix("automations:")
            queryCache.invalidatePrefix("trackers")
            queryCache.invalidatePrefix("trackers_with_stats")
        } else if (!queryCache.has("automations:all")) {
            setIsLoading(true)
        }
        setError(null)
        try {
            const [autoData, trackerData] = await Promise.all([
                getAutomations(forceRefresh),
                getTrackers(forceRefresh).catch((e) => {
                    console.error("Failed to load trackers list for automations", e)
                    return [] as Tracker[]
                }),
            ])
            setAutomations(autoData)
            setTrackers(trackerData)
            return { automations: autoData, trackers: trackerData }
        } catch (err) {
            console.error("Error loading automations", err)
            setError(err instanceof Error ? err : new Error("Failed to load automations"))
            throw err
        } finally {
            setIsLoading(false)
            setIsRefreshing(false)
        }
    }, [])

    useEffect(() => {
        let ignore = false
        Promise.all([
            getAutomations(),
            getTrackers().catch((e) => {
                console.error("Failed to load trackers list for automations", e)
                return [] as Tracker[]
            }),
        ])
            .then(([autoData, trackerData]) => {
                if (!ignore) {
                    setAutomations(autoData)
                    setTrackers(trackerData)
                    setError(null)
                    setIsLoading(false)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Error loading automations", err)
                    setError(err instanceof Error ? err : new Error("Failed to load automations"))
                    setIsLoading(false)
                }
            })

        return () => {
            ignore = true
        }
    }, [])

    const toggleEnabled = async (id: number, currentEnabled: boolean): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `toggle-${id}`
        setRunningActionId(actionKey)

        // Optimistic update
        setAutomations((prev) =>
            prev.map((a) => (a.id === id ? { ...a, is_enabled: !currentEnabled } : a))
        )

        try {
            await updateAutomation(id, { is_enabled: !currentEnabled })
            return { success: true }
        } catch (err) {
            // Revert
            setAutomations((prev) =>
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
            setAutomations((prev) => prev.filter((a) => a.id !== id))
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
        isLoading,
        isRefreshing,
        error,
        runningActionId,
        refetch,
        toggleEnabled,
        removeAutomation,
        runTest,
        setAutomations,
    }
}
