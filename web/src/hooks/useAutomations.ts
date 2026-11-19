import { useState, useCallback, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { Automation } from "../types/automation"
import { queries } from "../api/queries"
import { updateAutomation, deleteAutomation, testAutomation } from "../api/automation"

export function useAutomations() {
    const queryClient = useQueryClient()
    const automationsQuery = useQuery(queries.automations.list())
    // Trackers only label the automations, so the page still works without them.
    const trackersQuery = useQuery(queries.trackers.list())
    const automations = useMemo(() => automationsQuery.data ?? [], [automationsQuery.data])
    const trackers = useMemo(() => trackersQuery.data ?? [], [trackersQuery.data])
    const setAutomations = useCallback(
        (update: Automation[] | ((prev: Automation[] | undefined) => Automation[])) =>
            queryClient.setQueryData(queries.automations.list().queryKey, update),
        [queryClient]
    )
    const [runningActionId, setRunningActionId] = useState<string | null>(null)

    const refetchAutomations = automationsQuery.refetch
    const refetchTrackers = trackersQuery.refetch
    // Throws when the automations can't be loaded, so callers can report it.
    const refetch = useCallback(async () => {
        const [automationsResult] = await Promise.all([refetchAutomations(), refetchTrackers()])
        if (automationsResult.isError) throw automationsResult.error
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

    const runTest = async (id: number, trackerSlug?: string): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `test-${id}`
        setRunningActionId(actionKey)
        try {
            await testAutomation(id, trackerSlug)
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
        isRefreshing: automationsQuery.isRefetching,
        error: automationsQuery.error,
        runningActionId,
        refetch,
        toggleEnabled,
        removeAutomation,
        runTest,
        setAutomations,
    }
}
