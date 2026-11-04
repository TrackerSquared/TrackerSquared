import { useCallback, useEffect, useMemo, useState } from "react"
import {
    getSyncProfiles,
    getTrackerIndexers,
    saveTrackerIndexers,
    setIndexerActive,
    setIndexerSyncProfile,
    setTrackerIndexersActive,
    unlinkTrackerIndexers,
} from "../api/prowlarr"
import type { ProwlarrIndexer, ProwlarrSyncProfile } from "../types/prowlarr"

export interface UseTrackerProwlarrResult {
    indexers: ProwlarrIndexer[]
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

export function useTrackerProwlarr(trackerId: number): UseTrackerProwlarrResult {
    const isInvalidId = Number.isNaN(trackerId)
    const [indexers, setIndexers] = useState<ProwlarrIndexer[]>([])
    const [syncProfiles, setSyncProfiles] = useState<ProwlarrSyncProfile[]>([])
    const [isLoading, setIsLoading] = useState(!isInvalidId)
    const [error, setError] = useState<Error | null>(null)
    const [runningActionId, setRunningActionId] = useState<string | null>(null)
    const [reloadCounter, setReloadCounter] = useState(0)

    const refetch = useCallback(() => {
        setIsLoading(true)
        setError(null)
        setReloadCounter((c) => c + 1)
    }, [])

    useEffect(() => {
        if (Number.isNaN(trackerId)) return

        let ignore = false

        Promise.all([
            getTrackerIndexers(trackerId),
            getSyncProfiles(),
        ])
            .then(([indexersData, profilesData]) => {
                if (!ignore) {
                    setIndexers(indexersData)
                    setSyncProfiles(profilesData)
                    setError(null)
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load Prowlarr data for tracker", err)
                    setError(err instanceof Error ? err : new Error(String(err)))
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
    }, [trackerId, reloadCounter])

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
        []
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
        [indexers]
    )

    const toggleAllIndexers = useCallback(
        async (active: boolean): Promise<{ success: boolean; message?: string }> => {
            const actionId = "tracker-active"
            setRunningActionId(actionId)

            const previousIndexers = indexers

            // Optimistic update
            setIndexers((prev) => prev.map((idx) => ({ ...idx, enable: active })))

            try {
                await setTrackerIndexersActive(trackerId, active)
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
        [trackerId, indexers]
    )

    const linkIndexers = useCallback(
        async (prowlarrIds: number[]): Promise<{ success: boolean; message?: string }> => {
            const actionId = "link-indexers"
            setRunningActionId(actionId)

            try {
                await saveTrackerIndexers(trackerId, prowlarrIds)
                const updated = await getTrackerIndexers(trackerId)
                setIndexers(updated)
                return { success: true }
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to link indexers"
                return { success: false, message: msg }
            } finally {
                setRunningActionId(null)
            }
        },
        [trackerId]
    )

    const unlinkIndexer = useCallback(
        async (indexerId: number): Promise<{ success: boolean; message?: string }> => {
            const actionId = `unlink-${indexerId}`
            setRunningActionId(actionId)

            const remainingIds = indexers.filter((idx) => idx.id !== indexerId).map((idx) => idx.id)

            try {
                if (remainingIds.length === 0) {
                    await unlinkTrackerIndexers(trackerId)
                    setIndexers([])
                } else {
                    await saveTrackerIndexers(trackerId, remainingIds)
                    const updated = await getTrackerIndexers(trackerId)
                    setIndexers(updated)
                }
                return { success: true }
            } catch (err) {
                const msg = err instanceof Error ? err.message : "Failed to unlink indexer"
                return { success: false, message: msg }
            } finally {
                setRunningActionId(null)
            }
        },
        [trackerId, indexers]
    )

    return {
        indexers,
        syncProfiles,
        syncProfilesMap,
        isLoading,
        error,
        runningActionId,
        toggleIndexerActive,
        changeSyncProfile,
        toggleAllIndexers,
        linkIndexers,
        unlinkIndexer,
        refetch,
    }
}
