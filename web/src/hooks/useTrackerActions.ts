import { useCallback, useEffect, useState } from "react"
import axios from "axios"
import { getTrackerActions, performTrackerAction } from "../api/tracker"
import type { TrackerAction } from "../types/tracker"

import queryCache from "../utils/cache"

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
    const isInvalidId = Number.isNaN(trackerId)
    const cacheKey = `tracker_actions:${trackerId}`
    const [actions, setActions] = useState<TrackerAction[]>(() => {
        return !isInvalidId ? (queryCache.get<TrackerAction[]>(cacheKey) || []) : []
    })
    const [isLoading, setIsLoading] = useState(() => {
        return !isInvalidId && !queryCache.has(cacheKey)
    })
    const [error, setError] = useState<Error | null>(null)
    const [runningActionId, setRunningActionId] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<Record<string, ActionFeedback>>({})

    const refetch = useCallback(async (forceRefresh = false) => {
        if (Number.isNaN(trackerId)) return
        if (forceRefresh) {
            queryCache.invalidate(cacheKey)
        } else if (!queryCache.has(cacheKey)) {
            setIsLoading(true)
        }
        setError(null)
        try {
            const data = await getTrackerActions(trackerId, forceRefresh)
            setActions(data)
        } catch (err) {
            console.error("Failed to load tracker actions", err)
            setError(err instanceof Error ? err : new Error(String(err)))
            setActions([])
        } finally {
            setIsLoading(false)
        }
    }, [trackerId, cacheKey])

    const clearFeedback = useCallback((actionId: string) => {
        setFeedback((prev) => {
            if (!prev[actionId]) return prev
            const next = { ...prev }
            delete next[actionId]
            return next
        })
    }, [])

    useEffect(() => {
        if (Number.isNaN(trackerId)) {
            return
        }

        let ignore = false

        getTrackerActions(trackerId)
            .then((data) => {
                if (!ignore) {
                    setActions(data)
                    setError(null)
                    setIsLoading(false)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load tracker actions", err)
                    setError(err instanceof Error ? err : new Error(String(err)))
                    setActions([])
                    setIsLoading(false)
                }
            })

        return () => {
            ignore = true
        }
    }, [trackerId, cacheKey])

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
        isLoading,
        error,
        runningActionId,
        feedback,
        executeAction,
        clearFeedback,
        refetch,
    }
}
