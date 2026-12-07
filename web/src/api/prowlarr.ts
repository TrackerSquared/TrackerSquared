import apiClient, { isAxiosError, messageFromBody } from "./client"
import { prowlarrIndexersChanged, prowlarrSettingsChanged, trackerImported } from "./invalidation"
import { parseTracker } from "./tracker"
import type { ProwlarrIndexer, ProwlarrSyncProfile, ProwlarrActionPayload, ProwlarrCredentials, TrackerIndexers, ImportCandidate, ImportRequest, CredentialStatus } from "../types/prowlarr"
import type { Tracker, TrackerDTO } from "../types/tracker"
import { prowlarrTestErrorText } from "../utils/prowlarr"

const api = apiClient

export async function getSyncProfiles(): Promise<ProwlarrSyncProfile[]> {
    try {
        const { data } = await api.get<ProwlarrSyncProfile[]>("/prowlarr/sync-profiles")
        return Array.isArray(data) ? data : []
    } catch (err) {
        console.error("Failed to fetch Prowlarr sync profiles", err)
        throw err
    }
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

export async function getTrackerIndexers(trackerSlug: string): Promise<TrackerIndexers> {
    try {
        const { data } = await api.get<TrackerIndexers>(`/trackers/${trackerSlug}/prowlarr`)
        return data
    } catch (err) {
        console.error("Failed to fetch indexers for tracker %s", trackerSlug, err)
        throw err
    }
}

export async function saveTrackerIndexers(trackerSlug: string, prowlarrIds: number[]): Promise<void> {
    try {
        await api.put(`/trackers/${trackerSlug}/prowlarr`, {
            prowlarr_ids: prowlarrIds,
        })
        prowlarrIndexersChanged();
    } catch (err) {
        console.error("Failed to save indexers for tracker %s", trackerSlug, err)
        throw err
    }
}

export async function unlinkTrackerIndexers(trackerSlug: string): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerSlug}/prowlarr`)
        prowlarrIndexersChanged();
    } catch (err) {
        console.error("Failed to unlink indexers for tracker %s", trackerSlug, err)
        throw err
    }
}

export async function executeProwlarrAction(action: ProwlarrActionPayload): Promise<void> {
    try {
        await api.post("/actions/execute", action)
        prowlarrIndexersChanged();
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
            indexer_ids: String(indexerId),
            set_active: String(active),
        },
    });
    return res;
}

export async function setTrackerIndexersActive(trackerSlug: string, active: boolean): Promise<void> {
    const res = await executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_tracker_active",
        action_payload: {
            tracker_slugs: trackerSlug,
            set_active: String(active),
        },
    });
    return res;
}

export async function setIndexerSyncProfile(indexerId: number, syncProfileId: number): Promise<void> {
    return executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_sync_profile",
        action_payload: {
            indexer_ids: String(indexerId),
            sync_profile_id: String(syncProfileId),
        },
    })
}

export async function setIndexerPriority(indexerId: number, priority: number): Promise<void> {
    return executeProwlarrAction({
        action_type: "prowlarr",
        action_target: "set_priority",
        action_payload: {
            indexer_ids: String(indexerId),
            priority: String(priority),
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
        prowlarrSettingsChanged();
    } catch (err) {
        console.error("Failed to update Prowlarr credentials", err)
        throw err
    }
}

export async function deleteProwlarrCredentials(): Promise<void> {
    try {
        await api.delete("/prowlarr/credentials")
        prowlarrSettingsChanged();
    } catch (err) {
        console.error("Failed to delete Prowlarr credentials", err)
        throw err
    }
}

// Checks a URL and API key against Prowlarr without saving them. A blank
// api_key tests the URL with the saved key.
export async function testProwlarrCredentials(creds: ProwlarrCredentials): Promise<void> {
    try {
        await api.post("/prowlarr/credentials/test", creds)
    } catch (err) {
        console.error("Failed to test Prowlarr credentials", err)
        throw err
    }
}

// A failed credentials test as a sentence for the user. See prowlarrTestErrorText.
export function prowlarrTestErrorMessage(err: unknown): string {
    if (!isAxiosError(err)) return err instanceof Error ? err.message : "Something went wrong talking to Prowlarr."
    return prowlarrTestErrorText(err.response?.status, messageFromBody(err.response?.data))
}

// Every Prowlarr indexer, with the definition each one matched (if any).
export async function getImportCandidates(): Promise<ImportCandidate[]> {
    try {
        const { data } = await api.get<ImportCandidate[]>("/prowlarr/import")
        return Array.isArray(data) ? data : []
    } catch (err) {
        console.error("Failed to fetch Prowlarr import candidates", err)
        throw err
    }
}

export interface ImportResult {
    tracker: Tracker
    credential_status: CredentialStatus
}

// Creates one tracker (inactive) from the chosen indexers and links them. Its
// credentials are copied from Prowlarr where it can; credential_status says how
// that went. importErrorMessage (prowlarrImport.ts) words the failures.
export async function importTracker(request: ImportRequest): Promise<ImportResult> {
    try {
        const { data } = await api.post<{ tracker: TrackerDTO; credential_status: CredentialStatus }>("/prowlarr/import", request)
        trackerImported()
        return { tracker: parseTracker(data.tracker), credential_status: data.credential_status }
    } catch (err) {
        console.error("Failed to import tracker from Prowlarr", request, err)
        throw err
    }
}
