import type { DataSource, Source, SourceDTO } from "../types/tracker"
import apiClient, { isAxiosError, signalUnauthorized } from "./client"
import { sourcesChanged, sourcesSynced } from "./invalidation"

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

export async function getSources(trackerSlug: string): Promise<Source[]> {
    try {
        const { data } = await api.get<SourceDTO[] | null>(`/trackers/${trackerSlug}/sources`)
        return (data ?? []).map(parseSource);
    } catch (error) {
        console.error("failed to fetch sources", error)
        throw error
    }
}

export async function enableSource(trackerSlug: string, source: DataSource, frequencySeconds: number): Promise<void> {
    try {
        await api.post(`/trackers/${trackerSlug}/sources/${source}`, { frequency_seconds: frequencySeconds })
        sourcesChanged([trackerSlug]);
    } catch (error) {
        console.error("failed to enable source", error)
        throw error
    }
}

export async function updateSourceFrequency(trackerSlug: string, source: DataSource, frequencySeconds: number): Promise<void> {
    try {
        await api.put(`/trackers/${trackerSlug}/sources/${source}`, { frequency_seconds: frequencySeconds })
        sourcesChanged([trackerSlug]);
    } catch (error) {
        console.error("failed to update source frequency", error)
        throw error
    }
}

export async function disableSource(trackerSlug: string, source: DataSource): Promise<void> {
    try {
        await api.delete(`/trackers/${trackerSlug}/sources/${source}`)
        sourcesChanged([trackerSlug]);
    } catch (error) {
        console.error("failed to disable source", error)
        throw error
    }
}

export async function syncSource(trackerSlug: string, source: DataSource): Promise<void> {
    try {
        await api.post(`/trackers/${trackerSlug}/sources/${source}/sync`, null, { timeout: SYNC_TIMEOUT_MS })
    } catch (error) {
        console.error(`failed to sync ${source} source`, error)
        throw error
    } finally {
        // Even a failed sync may have stored partial data or changed status.
        sourcesSynced([trackerSlug]);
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
export async function syncTrackerSources(trackerSlug: string, sources: Source[]): Promise<SourceSyncResult[]> {
    const results: SourceSyncResult[] = [];
    for (const { source } of sources) {
        if (!SERVER_SYNCED_SOURCES.includes(source)) continue;
        try {
            await syncSource(trackerSlug, source);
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
    tracker_slug: string;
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
// Leave trackerSlugs empty to sync every tracker.
//
// Resolves with completed: true once the server sends its "done" event, or
// false if the stream ended without it. Aborting the signal only stops
// listening; the sync keeps running on the server.
export async function syncTrackers(
    trackerSlugs: string[],
    onResult: (result: BulkSyncResult) => void,
    signal?: AbortSignal
): Promise<{ completed: boolean }> {
    const params = trackerSlugs.length ? `?ids=${trackerSlugs.join(",")}` : "";
    const response = await fetch(`/api/trackers/sync${params}`, { method: "POST", signal });
    // Raw fetch skips the axios interceptor, so report an ended session here.
    if (response.status === 401) signalUnauthorized();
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
        sourcesSynced("all");
    }
    return { completed };
}
