export type QuiSyncMetric = "seedsize" | "seeding"

export interface QuiCredentials {
    url: string
    api_key?: string
}

export interface QuiTracker {
    tracker_slug: string
    group_name: string
    sync_metrics: QuiSyncMetric[]
}

// One of qui's tracker groups, summed across its instances.
export interface QuiGroup {
    group: string
    torrents: number
    size: number
}

// qui's tracker groups by name.
export type QuiGroups = Record<string, QuiGroup>
