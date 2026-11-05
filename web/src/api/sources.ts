import type { DataSource, Source, SourceDTO } from "../types/tracker"
import apiClient, { isAxiosError } from "./client"
import queryCache from "../utils/cache"

const api = apiClient;

// A manual sync runs synchronously on the server behind a per-host rate limiter,
// so it can take far longer than the client's default 30s timeout.
const SYNC_TIMEOUT_MS = 5 * 60_000;

// Sources the server can pull from; userscript data is pushed in by the script.
export const SERVER_SYNCED_SOURCES: readonly DataSource[] = ["api", "qui"];

export function parseSource(dto: SourceDTO): Source {
    return {
        ...dto,
        last_sync: dto.last_sync ? new Date(dto.last_sync) : null,
    }
}

function invalidateTrackerCaches(trackerId: number) {
    queryCache.invalidate("trackers");
    queryCache.invalidate("trackers_with_stats");
    queryCache.invalidate(`tracker:${trackerId}`);
    queryCache.invalidate(`tracker_stats:${trackerId}`);
    queryCache.invalidate(`tracker_sources:${trackerId}`);
}

export async function getSources(trackerId: number, forceRefresh = false): Promise<Source[]> {
    const cacheKey = `tracker_sources:${trackerId}`;
    if (!forceRefresh) {
        const cached = queryCache.get<Source[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<SourceDTO[] | null>(`/trackers/${trackerId}/sources`)
        const parsed = (data ?? []).map(parseSource);
        queryCache.set(cacheKey, parsed, 60_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch sources", error)
        throw error
    }
}

export async function enableSource(trackerId: number, source: DataSource, frequencySeconds: number): Promise<void> {
    try {
        await api.post(`/trackers/${trackerId}/sources/${source}`, { frequency_seconds: frequencySeconds })
        invalidateTrackerCaches(trackerId);
    } catch (error) {
        console.error("failed to enable source", error)
        throw error
    }
}

export async function updateSourceFrequency(trackerId: number, source: DataSource, frequencySeconds: number): Promise<void> {
    try {
        await api.put(`/trackers/${trackerId}/sources/${source}`, { frequency_seconds: frequencySeconds })
        invalidateTrackerCaches(trackerId);
    } catch (error) {
        console.error("failed to update source frequency", error)
        throw error
    }
}

export async function disableSource(trackerId: number, source: DataSource): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerId}/sources/${source}`)
        invalidateTrackerCaches(trackerId);
    } catch (error) {
        console.error("failed to disable source", error)
        throw error
    }
}

export async function syncSource(trackerId: number, source: DataSource): Promise<void> {
    try {
        await api.post(`/trackers/${trackerId}/sources/${source}/sync`, null, { timeout: SYNC_TIMEOUT_MS })
    } catch (error) {
        console.error(`failed to sync ${source} source`, error)
        throw error
    } finally {
        // Even a failed sync may have stored partial data or changed status.
        invalidateTrackerCaches(trackerId);
        queryCache.invalidate(`tracker_data:${trackerId}`);
        queryCache.invalidate("all_targets");
        queryCache.invalidate(`tracker_targets:${trackerId}`);
        queryCache.invalidate(`tracker_progression:${trackerId}`);
        queryCache.invalidate("datapoints");
        queryCache.invalidate("datapoints_count");
        queryCache.invalidate("analytics");
    }
}

// Turns a per-source sync failure into a short message for the user.
export function describeSyncError(error: unknown): string {
    if (!isAxiosError(error)) return "sync failed";
    if (error.code === "ECONNABORTED") return "timed out";
    switch (error.response?.status) {
        case 400:
            return "not configured";
        case 404:
            return "tracker not found";
        case 409:
            return "tracker inactive";
        case 422:
            return "credentials rejected";
        case 502:
            return "tracker unreachable";
        default:
            return "sync failed";
    }
}

export interface SourceSyncResult {
    source: DataSource;
    ok: boolean;
    error?: unknown;
}

// Syncs each enabled server-pulled source of one tracker, one after another, so
// the same tracker is never hit by two syncs at once. Never throws; callers get
// a result per source to report.
export async function syncTrackerSources(trackerId: number, sources: Source[]): Promise<SourceSyncResult[]> {
    const results: SourceSyncResult[] = [];
    for (const { source } of sources) {
        if (!SERVER_SYNCED_SOURCES.includes(source)) continue;
        try {
            await syncSource(trackerId, source);
            results.push({ source, ok: true });
        } catch (error) {
            results.push({ source, ok: false, error });
        }
    }
    return results;
}

export function hasServerSyncedSource(sources: Source[]): boolean {
    return sources.some((s) => SERVER_SYNCED_SOURCES.includes(s.source));
}

export type BulkSyncStatus = "ok" | "error" | "skipped"

export interface BulkSyncResult {
    tracker_id: number;
    source?: DataSource; // omitted when the whole tracker was skipped
    status: BulkSyncStatus;
    error?: string;
}

// Parses one SSE message ("field: value" lines). Returns the event name
// (default "message") and the joined data lines.
function parseSseMessage(raw: string): { event: string; data: string } {
    let event = "message";
    const data: string[] = [];
    for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    return { event, data: data.join("\n") };
}

// Syncs many trackers at once through POST /trackers/sync, which streams one
// result per tracker/source as Server-Sent Events. EventSource can't be used: it
// only does GET and reconnects on its own, which would start a second sync.
// Leave trackerIds empty to sync every tracker.
//
// Resolves with completed: true once the server sends its "done" event, or
// false if the stream ended without it. Aborting the signal only stops
// listening; the sync keeps running on the server.
export async function syncTrackers(
    trackerIds: number[],
    onResult: (result: BulkSyncResult) => void,
    signal?: AbortSignal
): Promise<{ completed: boolean }> {
    const params = trackerIds.length ? `?ids=${trackerIds.join(",")}` : "";
    const response = await fetch(`/api/trackers/sync${params}`, { method: "POST", signal });
    if (!response.ok || !response.body) {
        const message = (await response.text().catch(() => "")).trim();
        throw new Error(message || `Sync failed (${response.status})`);
    }

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let completed = false;
    try {
        while (!completed) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value.replace(/\r\n/g, "\n");
            const messages = buffer.split("\n\n");
            buffer = messages.pop() ?? ""; // keep a trailing partial message for the next chunk
            for (const raw of messages) {
                if (!raw.trim()) continue;
                const { event, data } = parseSseMessage(raw);
                if (event === "done") {
                    completed = true;
                    break;
                }
                try {
                    onResult(JSON.parse(data) as BulkSyncResult);
                } catch (error) {
                    console.error("failed to parse sync result", error, data);
                }
            }
        }
    } finally {
        reader.releaseLock();
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        queryCache.invalidate("tracker:");
        queryCache.invalidate("tracker_stats");
        queryCache.invalidate("tracker_sources");
        queryCache.invalidate("tracker_data");
        queryCache.invalidate("datapoints");
        queryCache.invalidate("datapoints_count");
        queryCache.invalidate("analytics");
    }
    return { completed };
}
