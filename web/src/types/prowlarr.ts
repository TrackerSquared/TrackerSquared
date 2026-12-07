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
    // Prowlarr prefers lower numbers: 1 is highest.
    priority: number
}

// A tracker's linked indexers. missing_ids are links to indexers that no
// longer exist in Prowlarr, so there's nothing to show for them but the ID.
export interface TrackerIndexers {
    indexers: ProwlarrIndexer[]
    missing_ids: number[]
}

export type ProwlarrActionTarget = "set_indexer_active" | "set_tracker_active" | "set_sync_profile" | "set_priority"

export interface ProwlarrActionPayload {
    action_type: "prowlarr"
    action_target: ProwlarrActionTarget
    action_payload: Record<string, string>
}

export interface ProwlarrCredentials {
    url: string
    api_key?: string
}

// Which credentials Prowlarr holds for an indexer. Never the values: the
// server reads those itself when importing.
export interface ProwlarrCredentialsPresent {
    has_username: boolean
    has_password: boolean
    has_api_key: boolean
    has_cookies: boolean
}

// A Prowlarr indexer that could become a tracker. slug is the definition it
// matched by host, or null when none did (it can't be imported).
export interface ImportCandidate {
    prowlarr_id: number
    name: string
    url: string
    slug: string | null
    enabled: boolean
    credentials_present: ProwlarrCredentialsPresent
}

// Imports one tracker, linking every chosen indexer. They must all match
// tracker_slug's definition.
export interface ImportRequest {
    tracker_slug: string
    prowlarr_ids: number[]
}

// What happened to Prowlarr's key when importing. Anything but "saved" and
// "not_needed" means the user has to add credentials themselves.
export type CredentialStatus =
    | "saved"
    | "missing"
    | "not_needed"
    | "rejected"
    | "unreachable"
    | "unexpected"
    | "failed"
