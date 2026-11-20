export interface ProwlarrSyncProfile {
    id: number
    name: string
    enableRss: boolean
    enableAutomaticSearch: boolean
    enableInteractiveSearch: boolean
    minimumSeeders: number
}

export interface ProwlarrIndexer {
    id: number
    name: string
    enable: boolean
    indexerUrls?: string[]
    appProfileId: number
}

// A tracker's linked indexers. missing_ids are links to indexers that no
// longer exist in Prowlarr, so there's nothing to show for them but the ID.
export interface TrackerIndexers {
    indexers: ProwlarrIndexer[]
    missing_ids: number[]
}

export type ProwlarrActionTarget = "set_indexer_active" | "set_tracker_active" | "set_sync_profile"

export interface ProwlarrActionPayload {
    action_type: "prowlarr"
    action_target: ProwlarrActionTarget
    action_payload: Record<string, string>
}

export interface ProwlarrCredentials {
    url: string
    api_key?: string
}
