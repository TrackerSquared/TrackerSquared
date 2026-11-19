import { useCallback, useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import axios from "axios"
import { queries } from "../api/queries"
import { performTrackerAction } from "../api/tracker"
import type { TrackerAction } from "../types/tracker"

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
    refetch: () => Promise<void>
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

export const useTrackerActions = (trackerSlug: string): UseTrackerActionsResult => {
    const query = useQuery({ ...queries.tracker.actions(trackerSlug), enabled: trackerSlug !== "" })
    const actions = useMemo(() => query.data ?? [], [query.data])
    const [runningActionId, setRunningActionId] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<Record<string, ActionFeedback>>({})

    const refetchQuery = query.refetch
    const refetch = useCallback(async () => {
        await refetchQuery()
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
            await performTrackerAction(trackerSlug, actionId)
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
    }, [trackerSlug, runningActionId, clearFeedback])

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
