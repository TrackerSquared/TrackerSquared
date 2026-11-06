import { queryKeys } from "../api/queryKeys"
import { useCallback, useMemo, useState } from "react"
import axios from "axios"
import { getTrackerActions, performTrackerAction } from "../api/tracker"
import type { TrackerAction } from "../types/tracker"
import { useQuery } from "./useQuery"

export interface ActionFeedback {
    type: "success" | "error"
    message: string
}

export interface ActionResult {
    success: boolean
    message: string
}

export interface UseTrackerActionsResult {
    actions: TrackerAction[]
    isLoading: boolean
    error: Error | null
    runningActionId: string | null
    feedback: Record<string, ActionFeedback>
    executeAction: (actionId: string) => Promise<ActionResult>
    clearFeedback: (actionId: string) => void
    refetch: (forceRefresh?: boolean) => Promise<void>
}

function parseErrorMessage(err: unknown): string {
    if (axios.isAxiosError(err)) {
        if (err.response?.status === 401) {
            return "Invalid credentials. Please verify your tracker credentials."
        }
        if (err.response?.status === 502) {
            return "Upstream tracker is unreachable. Please try again later."
        }
        if (err.response?.status === 404) {
            return "Tracker or action not found."
        }
        if (typeof err.response?.data === "string" && err.response.data.trim().length > 0) {
            return err.response.data.trim()
        }
        if (err.response?.data && typeof err.response.data === "object" && "message" in err.response.data) {
            return String((err.response.data as { message: unknown }).message)
        }
    }
    if (err instanceof Error) {
        return err.message
    }
    return "Failed to execute action. Please try again."
}

export const useTrackerActions = (trackerId: number): UseTrackerActionsResult => {
    const query = useQuery<TrackerAction[]>(
        queryKeys.tracker.actions(trackerId),
        () => getTrackerActions(trackerId),
        { enabled: !Number.isNaN(trackerId) }
    )
    const actions = useMemo(() => query.data ?? [], [query.data])
    const [runningActionId, setRunningActionId] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<Record<string, ActionFeedback>>({})

    const refetchQuery = query.refetch
    const refetch = useCallback(async (forceRefresh = false) => {
        await refetchQuery(forceRefresh)
    }, [refetchQuery])

    const clearFeedback = useCallback((actionId: string) => {
        setFeedback((prev) => {
            if (!prev[actionId]) return prev
            const next = { ...prev }
            delete next[actionId]
            return next
        })
    }, [])

    const executeAction = useCallback(async (actionId: string): Promise<ActionResult> => {
        if (runningActionId) {
            return { success: false, message: "Another action is currently running." }
        }
        setRunningActionId(actionId)
        clearFeedback(actionId)

        try {
            await performTrackerAction(trackerId, actionId)
            const message = "Action completed successfully!"
            setFeedback((prev) => ({
                ...prev,
                [actionId]: {
                    type: "success",
                    message,
                },
            }))
            return { success: true, message }
        } catch (err: unknown) {
            const message = parseErrorMessage(err)
            setFeedback((prev) => ({
                ...prev,
                [actionId]: {
                    type: "error",
                    message,
                },
            }))
            return { success: false, message }
        } finally {
            setRunningActionId(null)
        }
    }, [trackerId, runningActionId, clearFeedback])

    return {
        actions,
        isLoading: query.isLoading,
        error: query.error,
        runningActionId,
        feedback,
        executeAction,
        clearFeedback,
        refetch,
    }
}
