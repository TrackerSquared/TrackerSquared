import { useCallback, useEffect, useRef, useState } from "react"
import { describeSyncError, hasServerSyncedSource, syncTrackerSources } from "../api/sources"
import type { Source } from "../types/tracker"
import { SOURCE_LABELS } from "../utils/sources"

export interface UseSourceSyncResult {
    // False when the tracker has no api or qui source, since only those can be pulled.
    canSync: boolean
    isSyncing: boolean
    // Short status shown for a few seconds after a sync, e.g. "Synced" or "qui: credentials rejected".
    feedback: string | null
    sync: () => Promise<void>
}

const FEEDBACK_MS = 3000

// Syncs one tracker's enabled api/qui sources one after another and summarises
// the outcome. Used by the dashboard card, list item and trackers table row.
export function useSourceSync(trackerSlug: string, sources: Source[], onSynced?: () => void): UseSourceSyncResult {
    const [isSyncing, setIsSyncing] = useState(false)
    const [feedback, setFeedback] = useState<string | null>(null)
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => () => {
        if (timerRef.current) clearTimeout(timerRef.current)
    }, [])

    const canSync = hasServerSyncedSource(sources)

    const sync = useCallback(async () => {
        if (isSyncing || !canSync) return
        setIsSyncing(true)
        setFeedback(null)
        const results = await syncTrackerSources(trackerSlug, sources)
        const failures = results.filter((r) => !r.ok)
        setFeedback(
            failures.length === 0
                ? "Synced"
                : failures.map((f) => `${SOURCE_LABELS[f.source]}: ${describeSyncError(f.error)}`).join(", ")
        )
        if (timerRef.current) clearTimeout(timerRef.current)
        timerRef.current = setTimeout(() => setFeedback(null), FEEDBACK_MS)
        setIsSyncing(false)
        // Refresh even after a partial failure: the sources that worked stored new data.
        if (failures.length < results.length) onSynced?.()
    }, [trackerSlug, sources, isSyncing, canSync, onSynced])

    return { canSync, isSyncing, feedback, sync }
}
