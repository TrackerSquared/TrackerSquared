import { useState, useEffect, useCallback } from "react"
import type { Automation } from "../types/automation"
import {
    getTrackerAutomations,
    updateAutomation,
    unlinkTrackerFromAutomation,
    testAutomation,
} from "../api/automation"

export function useTrackerAutomations(trackerId: number) {
    const [automations, setAutomations] = useState<Automation[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [error, setError] = useState<Error | null>(null)
    const [runningActionId, setRunningActionId] = useState<string | null>(null)
    const [retryCount, setRetryCount] = useState(0)

    const refetch = useCallback(() => {
        setIsLoading(true)
        setError(null)
        setRetryCount((c) => c + 1)
    }, [])

    useEffect(() => {
        if (Number.isNaN(trackerId)) return
        let ignore = false

        getTrackerAutomations(trackerId)
            .then((data) => {
                if (!ignore) {
                    setAutomations(data)
                    setError(null)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error(`Failed to fetch automations for tracker ${trackerId}`, err)
                    setError(err instanceof Error ? err : new Error("Failed to load automations"))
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
    }, [trackerId, retryCount])

    const toggleEnabled = async (id: number, currentEnabled: boolean): Promise<{ success: boolean; message?: string }> => {
        const actionKey = `toggle-${id}`
        setRunningActionId(actionKey)

        setAutomations((prev) =>
            prev.map((a) => (a.id === id ? { ...a, is_enabled: !currentEnabled } : a))
        )

        try {
            await updateAutomation(id, { is_enabled: !currentEnabled })
            return { success: true }
        } catch (err) {
            setAutomations((prev) =>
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
            setAutomations((prev) => prev.filter((a) => a.id !== id))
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
        isLoading,
        error,
        runningActionId,
        refetch,
        toggleEnabled,
        unlink,
        runTest,
        setAutomations,
    }
}
