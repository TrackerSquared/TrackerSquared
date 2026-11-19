export type QuiSyncMetric = "seedsize" | "seeding" | "upload" | "download"

export interface QuiCredentials {
    url: string
    api_key?: string
}

export interface QuiTracker {
    tracker_slug: string
    tracker_urls: string[]
    sync_metrics: QuiSyncMetric[]
}

export type QuiConfigurations = Record<string, string[]>
