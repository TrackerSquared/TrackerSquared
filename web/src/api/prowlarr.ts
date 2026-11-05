import apiClient, { isAxiosError } from "./client"
import queryCache from "../utils/cache"
import type { ProwlarrIndexer, ProwlarrSyncProfile, ProwlarrActionPayload, ProwlarrCredentials } from "../types/prowlarr"

const api = apiClient

let syncProfilesCache: ProwlarrSyncProfile[] | null = null
let syncProfilesPromise: Promise<ProwlarrSyncProfile[]> | null = null

export async function getSyncProfiles(forceRefresh = false): Promise<ProwlarrSyncProfile[]> {
    if (syncProfilesCache && !forceRefresh) {
        return syncProfilesCache
    }
    if (syncProfilesPromise && !forceRefresh) {
        return syncProfilesPromise
    }

    syncProfilesPromise = api.get<ProwlarrSyncProfile[]>("/prowlarr/sync-profiles")
        .then((res) => {
            syncProfilesCache = Array.isArray(res.data) ? res.data : []
            syncProfilesPromise = null
            return syncProfilesCache
        })
        .catch((err) => {
            syncProfilesPromise = null
            console.error("Failed to fetch Prowlarr sync profiles", err)
            throw err
        })

    return syncProfilesPromise
}

export async function getAllIndexers(): Promise<ProwlarrIndexer[]> {
    try {
        const { data } = await api.get<ProwlarrIndexer[]>("/prowlarr/indexers")
        const indexers = Array.isArray(data) ? data : []
        return indexers;
    } catch (err) {
        console.error("Failed to fetch all Prowlarr indexers", err)
        throw err
    }
}

export async function getTrackerIndexers(trackerId: number): Promise<ProwlarrIndexer[]> {
    try {
        const { data } = await api.get<ProwlarrIndexer[]>(`/trackers/${trackerId}/prowlarr`)
        return Array.isArray(data) ? data : [];
    } catch (err) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return []
        }
        console.error(`Failed to fetch indexers for tracker ${trackerId}`, err)
        throw err
    }
}

export async function saveTrackerIndexers(trackerId: number, prowlarrIds: number[]): Promise<void> {
    try {
        await api.put(`/trackers/${trackerId}/prowlarr`, {
            prowlarr_ids: prowlarrIds,
        })
        // The Trackers page holds every tracker's links under one key.
        queryCache.invalidate("prowlarr_indexers");
    } catch (err) {
        console.error(`Failed to save indexers for tracker ${trackerId}`, err)
        throw err
    }
}

export async function unlinkTrackerIndexers(trackerId: number): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerId}/prowlarr`)
        // The Trackers page holds every tracker's links under one key.
        queryCache.invalidate("prowlarr_indexers");
    } catch (err) {
        console.error(`Failed to unlink indexers for tracker ${trackerId}`, err)
        throw err
    }
}

export async function executeProwlarrAction(action: ProwlarrActionPayload): Promise<void> {
    try {
        await api.post("/actions/execute", action)
        queryCache.invalidate("prowlarr_indexers");
    } catch (err) {
        console.error("Failed to execute Prowlarr action", action, err)
        throw err
    }
}

export async function setIndexerActive(indexerId: number, active: boolean): Promise<void> {
    const res = await executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_indexer_active",
        action_payload: {
            tracker_prowlarr_id: String(indexerId),
            set_active: String(active),
        },
    });
    queryCache.invalidate("prowlarr_indexers");
    return res;
}

export async function setTrackerIndexersActive(trackerId: number, active: boolean): Promise<void> {
    const res = await executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_tracker_active",
        action_payload: {
            tracker_id: String(trackerId),
            set_active: String(active),
        },
    });
    queryCache.invalidate(`prowlarr_indexers:${trackerId}`);
    return res;
}

export async function setIndexerSyncProfile(indexerId: number, syncProfileId: number): Promise<void> {
    return executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_sync_profile",
        action_payload: {
            tracker_prowlarr_id: String(indexerId),
            sync_profile_id: String(syncProfileId),
        },
    })
}

export async function getProwlarrCredentials(): Promise<ProwlarrCredentials | null> {
    try {
        const { data } = await api.get<ProwlarrCredentials>("/prowlarr/credentials")
        return data
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) {
            return null
        }
        console.error("Failed to fetch Prowlarr credentials", err)
        throw err
    }
}

export async function updateProwlarrCredentials(creds: ProwlarrCredentials): Promise<void> {
    try {
        await api.put("/prowlarr/credentials", creds)
        syncProfilesCache = null
        queryCache.invalidate("prowlarr");
        queryCache.invalidate("prowlarr_indexers");
    } catch (err) {
        console.error("Failed to update Prowlarr credentials", err)
        throw err
    }
}

export async function deleteProwlarrCredentials(): Promise<void> {
    try {
        await api.delete("/prowlarr/credentials")
        syncProfilesCache = null
        queryCache.invalidate("prowlarr");
        queryCache.invalidate("prowlarr_indexers");
    } catch (err) {
        console.error("Failed to delete Prowlarr credentials", err)
        throw err
    }
}
