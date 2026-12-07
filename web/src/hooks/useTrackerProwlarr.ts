import { useCallback, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queries } from "../api/queries"
import {
    saveTrackerIndexers,
    setIndexerActive,
    setIndexerPriority,
    setIndexerSyncProfile,
    setTrackerIndexersActive,
    unlinkTrackerIndexers,
} from "../api/prowlarr"
import type { ProwlarrIndexer, ProwlarrSyncProfile, TrackerIndexers } from "../types/prowlarr"

const NO_IDS: number[] = []

export interface UseTrackerProwlarrResult {
    indexers: ProwlarrIndexer[]
    // Linked IDs Prowlarr no longer has.
    missingIds: number[]
    syncProfiles: ProwlarrSyncProfile[]
    syncProfilesMap: Map<number, ProwlarrSyncProfile>
    isLoading: boolean
    error: Error | null
    // Every request in flight, by ID: toggle-<id>, profile-<id>, priority-<id>,
    // unlink-<id>, tracker-active and link-indexers. Edits to different
    // indexers, or different fields, can run side by side.
    runningActionIds: ReadonlySet<string>
    toggleIndexerActive: (indexerId: number, currentEnable: boolean) => Promise<{ success: boolean; message?: string }>
    changeSyncProfile: (indexerId: number, newProfileId: number) => Promise<{ success: boolean; message?: string }>
    changePriority: (indexerId: number, priority: number) => Promise<{ success: boolean; message?: string }>
    toggleAllIndexers: (active: boolean) => Promise<{ success: boolean; message?: string }>
    linkIndexers: (prowlarrIds: number[]) => Promise<{ success: boolean; message?: string }>
    unlinkIndexer: (indexerId: number) => Promise<{ success: boolean; message?: string }>
    refetch: () => void
}

export function useTrackerProwlarr(trackerSlug: string): UseTrackerProwlarrResult {
    const enabled = trackerSlug !== ""
    const queryClient = useQueryClient()
    const indexersQuery = useQuery({ ...queries.tracker.prowlarrIndexers(trackerSlug), enabled })
    const profilesQuery = useQuery({ ...queries.prowlarr.syncProfiles(), enabled })
    const indexers = useMemo(() => indexersQuery.data?.indexers ?? [], [indexersQuery.data])
    const missingIds = indexersQuery.data?.missing_ids ?? NO_IDS
    const syncProfiles = useMemo(() => profilesQuery.data ?? [], [profilesQuery.data])
    // Optimistic edits to the indexers; the missing IDs are left as they are.
    const setIndexers = useCallback(
        (update: ProwlarrIndexer[] | ((prev: ProwlarrIndexer[]) => ProwlarrIndexer[])) =>
            queryClient.setQueryData<TrackerIndexers>(queries.tracker.prowlarrIndexers(trackerSlug).queryKey, (prev) => {
                if (!prev) return prev
                return { ...prev, indexers: typeof update === "function" ? update(prev.indexers) : update }
            }),
        [queryClient, trackerSlug]
    )
    const [runningActionIds, setRunningActionIds] = useState<ReadonlySet<string>>(() => new Set())
    const startAction = useCallback((id: string) => setRunningActionIds((prev) => new Set(prev).add(id)), [])
    const finishAction = useCallback(
        (id: string) =>
            setRunningActionIds((prev) => {
                const next = new Set(prev)
                next.delete(id)
                return next
            }),
        []
    )

    const refetchIndexers = indexersQuery.refetch
    const refetchProfiles = profilesQuery.refetch
    const refetch = useCallback(() => {
        refetchIndexers()
        refetchProfiles()
    }, [refetchIndexers, refetchProfiles])

    const syncProfilesMap = useMemo(() => {
        const map = new Map<number, ProwlarrSyncProfile>()
        for (const sp of syncProfiles) {
            map.set(sp.id, sp)
        }
        return map
    }, [syncProfiles])

    const toggleIndexerActive = useCallback(
        async (indexerId: number, currentEnable: boolean): Promise<{ success: boolean; message?: string }> => {
            const actionId = `toggle-${indexerId}`
            startAction(actionId)

            const targetActive = !currentEnable
            // Optimistic update
            setIndexers((prev) =>
                prev.map((idx) => (idx.id === indexerId ? { ...idx, enable: targetActive } : idx))
            )

            try {
                await setIndexerActive(indexerId, targetActive)
                return { success: true }
            } catch (err) {
                // Revert optimistic update
                setIndexers((prev) =>
                    prev.map((idx) => (idx.id === indexerId ? { ...idx, enable: currentEnable } : idx))
                )
                const msg = err instanceof Error ? err.message : "Failed to toggle indexer status"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [setIndexers, startAction, finishAction]
    )

    const changeSyncProfile = useCallback(
        async (indexerId: number, newProfileId: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `profile-${indexerId}`
            startAction(actionId)

            const previousProfileId = indexers.find((i) => i.id === indexerId)?.appProfileId

            // Optimistic update
            setIndexers((prev) =>
                prev.map((idx) => (idx.id === indexerId ? { ...idx, appProfileId: newProfileId } : idx))
            )

            try {
                await setIndexerSyncProfile(indexerId, newProfileId)
                return { success: true }
            } catch (err) {
                // Revert optimistic update
                if (previousProfileId !== undefined) {
                    setIndexers((prev) =>
                        prev.map((idx) => (idx.id === indexerId ? { ...idx, appProfileId: previousProfileId } : idx))
                    )
                }
                const msg = err instanceof Error ? err.message : "Failed to change sync profile"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [indexers, setIndexers, startAction, finishAction]
    )

    const changePriority = useCallback(
        async (indexerId: number, priority: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `priority-${indexerId}`
            startAction(actionId)

            const previousPriority = indexers.find((i) => i.id === indexerId)?.priority

            // Optimistic update
            setIndexers((prev) => prev.map((idx) => (idx.id === indexerId ? { ...idx, priority } : idx)))

            try {
                await setIndexerPriority(indexerId, priority)
                return { success: true }
            } catch (err) {
                // Revert optimistic update
                if (previousPriority !== undefined) {
                    setIndexers((prev) =>
                        prev.map((idx) => (idx.id === indexerId ? { ...idx, priority: previousPriority } : idx))
                    )
                }
                const msg = err instanceof Error ? err.message : "Failed to change priority"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [indexers, setIndexers, startAction, finishAction]
    )

    const toggleAllIndexers = useCallback(
        async (active: boolean): Promise<{ success: boolean; message?: string }> => {
            const actionId = "tracker-active"
            startAction(actionId)

            const previousIndexers = indexers

            // Optimistic update
            setIndexers((prev) => prev.map((idx) => ({ ...idx, enable: active })))

            try {
                await setTrackerIndexersActive(trackerSlug, active)
                return { success: true }
            } catch (err) {
                // Revert
                setIndexers(previousIndexers)
                const msg = err instanceof Error ? err.message : "Failed to update all indexers"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [trackerSlug, indexers, setIndexers, startAction, finishAction]
    )

    const linkIndexers = useCallback(
        async (prowlarrIds: number[]): Promise<{ success: boolean; message?: string }> => {
            const actionId = "link-indexers"
            startAction(actionId)

            try {
                await saveTrackerIndexers(trackerSlug, prowlarrIds)
                // Saving cleared the cached list; wait for it to reload.
                await refetchIndexers()
                return { success: true }
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to link indexers"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [trackerSlug, refetchIndexers, startAction, finishAction]
    )

    const unlinkIndexer = useCallback(
        async (indexerId: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `unlink-${indexerId}`
            startAction(actionId)

            // Every other link stays, including ones Prowlarr no longer has.
            const remainingIds = [...indexers.map((idx) => idx.id), ...missingIds].filter((id) => id !== indexerId)

            try {
                if (remainingIds.length === 0) {
                    await unlinkTrackerIndexers(trackerSlug)
                } else {
                    await saveTrackerIndexers(trackerSlug, remainingIds)
                }
                await refetchIndexers()
                return { success: true }
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to unlink indexer"
                return { success: false, message: msg }
            } finally {
                finishAction(actionId)
            }
        },
        [trackerSlug, indexers, missingIds, refetchIndexers, startAction, finishAction]
    )

    return {
        indexers,
        missingIds,
        syncProfiles,
        syncProfilesMap,
        isLoading: indexersQuery.isLoading || profilesQuery.isLoading,
        error: indexersQuery.error ?? profilesQuery.error,
        runningActionIds,
        toggleIndexerActive,
        changeSyncProfile,
        changePriority,
        toggleAllIndexers,
        linkIndexers,
        unlinkIndexer,
        refetch,
    }
}
