import { useCallback, useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { queries } from "../api/queries"
import {
    saveTrackerIndexers,
    setIndexerActive,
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
    runningActionId: string | null
    toggleIndexerActive: (indexerId: number, currentEnable: boolean) => Promise<{ success: boolean; message?: string }>
    changeSyncProfile: (indexerId: number, newProfileId: number) => Promise<{ success: boolean; message?: string }>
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
    const [runningActionId, setRunningActionId] = useState<string | null>(null)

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
            setRunningActionId(actionId)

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
                setRunningActionId(null)
            }
        },
        [setIndexers]
    )

    const changeSyncProfile = useCallback(
        async (indexerId: number, newProfileId: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `profile-${indexerId}`
            setRunningActionId(actionId)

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
                setRunningActionId(null)
            }
        },
        [indexers, setIndexers]
    )

    const toggleAllIndexers = useCallback(
        async (active: boolean): Promise<{ success: boolean; message?: string }> => {
            const actionId = "tracker-active"
            setRunningActionId(actionId)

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
                setRunningActionId(null)
            }
        },
        [trackerSlug, indexers, setIndexers]
    )

    const linkIndexers = useCallback(
        async (prowlarrIds: number[]): Promise<{ success: boolean; message?: string }> => {
            const actionId = "link-indexers"
            setRunningActionId(actionId)

            try {
                await saveTrackerIndexers(trackerSlug, prowlarrIds)
                // Saving cleared the cached list; wait for it to reload.
                await refetchIndexers()
                return { success: true }
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to link indexers"
                return { success: false, message: msg }
            } finally {
                setRunningActionId(null)
            }
        },
        [trackerSlug, refetchIndexers]
    )

    const unlinkIndexer = useCallback(
        async (indexerId: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `unlink-${indexerId}`
            setRunningActionId(actionId)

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
                setRunningActionId(null)
            }
        },
        [trackerSlug, indexers, missingIds, refetchIndexers]
    )

    return {
        indexers,
        missingIds,
        syncProfiles,
        syncProfilesMap,
        isLoading: indexersQuery.isLoading || profilesQuery.isLoading,
        error: indexersQuery.error ?? profilesQuery.error,
        runningActionId,
        toggleIndexerActive,
        changeSyncProfile,
        toggleAllIndexers,
        linkIndexers,
        unlinkIndexer,
        refetch,
    }
}
