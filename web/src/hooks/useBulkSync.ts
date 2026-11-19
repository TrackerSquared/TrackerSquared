import { useCallback, useEffect, useRef, useState } from "react"
import { syncTrackers, type BulkSyncResult } from "../api/sources"
import { SOURCE_LABELS } from "../utils/sources"

export interface BulkSyncSummary {
    ok: number
    failed: number
    skipped: number
    // False when the stream ended without the server's "done" event.
    completed: boolean
    failures: BulkSyncResult[]
}

export interface UseBulkSyncResult {
    isSyncing: boolean
    // Results received so far in the current run, in arrival order.
    results: BulkSyncResult[]
    // Pass no IDs to sync every tracker. Resolves with a summary, or null if a
    // run was already in progress or the request itself failed.
    run: (trackerSlugs?: string[]) => Promise<BulkSyncSummary | null>
}

// Drives POST /trackers/sync and collects its streamed results. Leaving the
// page stops listening, but the sync carries on on the server.
export function useBulkSync(): UseBulkSyncResult {
    const [isSyncing, setIsSyncing] = useState(false)
    const [results, setResults] = useState<BulkSyncResult[]>([])
    const abortRef = useRef<AbortController | null>(null)

    useEffect(() => () => abortRef.current?.abort(), [])

    const run = useCallback(async (trackerSlugs: string[] = []) => {
        if (abortRef.current) return null
        const controller = new AbortController()
        abortRef.current = controller
        setIsSyncing(true)
        setResults([])

        const received: BulkSyncResult[] = []
        try {
            const { completed } = await syncTrackers(
                trackerSlugs,
                (result) => {
                    received.push(result)
                    setResults((prev) => [...prev, result])
                },
                controller.signal
            )
            const failures = received.filter((r) => r.status === "error")
            return {
                ok: received.filter((r) => r.status === "ok").length,
                failed: failures.length,
                skipped: received.filter((r) => r.status === "skipped").length,
                completed,
                failures,
            }
        } catch (error) {
            if (!controller.signal.aborted) console.error("bulk sync failed", error)
            return null
        } finally {
            abortRef.current = null
            setIsSyncing(false)
        }
    }, [])

    return { isSyncing, results, run }
}

// One-line summary of a finished run, plus one line per failure for a tooltip.
export function describeBulkSync(
    summary: BulkSyncSummary | null,
    trackerName: (slug: string) => string
): { message: string; details: string } {
    if (!summary) return { message: "Sync failed", details: "" }
    if (summary.ok + summary.failed === 0) {
        return { message: "Nothing to sync: no active trackers with API or qui sources", details: "" }
    }
    const parts = [`Synced ${summary.ok}`]
    if (summary.failed > 0) parts.push(`${summary.failed} failed`)
    if (!summary.completed) parts.push("connection lost, check back shortly")
    const details = summary.failures
        .map((f) => `${trackerName(f.tracker_slug)}${f.source ? ` (${SOURCE_LABELS[f.source]})` : ""}: ${f.error ?? "failed"}`)
        .join("\n")
    return { message: parts.join(" · "), details }
}
