import { useCallback, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { Automation } from "../types/automation"
import { queries } from "../api/queries"
import { unlinkTrackerFromAutomation } from "../api/automation"

export function useTrackerAutomations(trackerSlug: string) {
    const queryClient = useQueryClient()
    const query = useQuery({ ...queries.tracker.automations(trackerSlug), enabled: trackerSlug !== "" })
    const automations = useMemo(() => query.data ?? [], [query.data])
    const setAutomations = useCallback(
        (update: Automation[] | ((prev: Automation[] | undefined) => Automation[])) =>
            queryClient.setQueryData(queries.tracker.automations(trackerSlug).queryKey, update),
        [queryClient, trackerSlug]
    )

    const refetchQuery = query.refetch
    const refetch = useCallback(() => {
        refetchQuery()
    }, [refetchQuery])

    // Takes the automation off this tracker; the automation itself is kept.
    const unlink = async (id: number): Promise<{ success: boolean; message?: string }> => {
        try {
            await unlinkTrackerFromAutomation(id, trackerSlug)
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
        isLoading: query.isLoading || query.isRefetching,
        error: query.error,
        refetch,
        unlink,
        setAutomations,
    }
}
