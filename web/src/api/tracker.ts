import type { GetDataRequest, CreateTrackerInput, QueryRange, Tracker, TrackerDataPoint, TrackerDataPointDTO, TrackerDTO, TrackerStats, TrackerStatsDTO, Credentials, UpdateCredentialsInput, UpdateTrackerInput, TrackerWithStats, TrackerWithStatsDTO, DefinitionDTO, TrackerAction, CredentialTestResult, CredentialTestFailureReason } from "../types/tracker"
import apiClient, { isAxiosError } from "./client"
import { parseSource } from "./sources"
import queryCache from "../utils/cache"

const api = apiClient;

function parseTracker(dto: TrackerDTO): Tracker {
    return {
        ...dto,
        join_date: dto.join_date ? new Date(dto.join_date) : null,
        last_sync: new Date(dto.last_sync),
        last_group_event: dto.last_group_event
            ? {
                ...dto.last_group_event,
                timestamp: new Date(dto.last_group_event.timestamp),
            }
            : null,
    }
}

function parseTrackerWithStats(dto: TrackerWithStatsDTO): TrackerWithStats {
    return {
        tracker: parseTracker(dto.tracker),
        stats: parseTrackerStats(dto.stats),
        custom_metrics: dto.custom_metrics,
        sources: (dto.sources ?? []).map(parseSource),
    }
}

function parseTrackerData(dto: TrackerDataPointDTO): TrackerDataPoint {
    return {
        ...dto,
        timestamp: new Date(dto.timestamp)
    }
}

function parseTrackerStats(dto: TrackerStatsDTO | null): TrackerStats | null {
    if (!dto) return null;
    return {
        ...dto,
        start: new Date(dto.start),
        end: new Date(dto.end),
    }
}

export async function getTrackers(forceRefresh = false): Promise<Tracker[]> {
    const cacheKey = "trackers:all";
    if (!forceRefresh) {
        const cached = queryCache.get<Tracker[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data: raw } = await api.get<TrackerDTO[]>("/trackers")
        if (!raw || !Array.isArray(raw)) return []
        const parsed = raw.map(parseTracker);
        queryCache.set(cacheKey, parsed, 180_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch trackers", error)
        throw error
    }
}

export function normalizeQueryRange(range?: QueryRange): QueryRange {
    if (!range) return "";
    if (range === "1m" || range === "30d") return "1M";
    if (range === "7d") return "1w";
    if (range === "24h") return "1d";
    return range;
}

// The single source of truth for this query's cache key. Pages that read or
// subscribe to the cache use it too, so they always agree with the fetch.
export function trackersWithStatsKey({
    range = "1w",
    from,
    to,
}: {
    range?: QueryRange;
    from?: Date | string;
    to?: Date | string;
} = {}): string {
    const iso = (d?: Date | string) => (d instanceof Date ? d.toISOString() : d || "");
    return `trackers_with_stats:${normalizeQueryRange(range)}:${iso(from)}:${iso(to)}`;
}

export async function getTrackersWithStats({
    range = "1w",
    from,
    to,
    forceRefresh = false,
}: {
    range?: QueryRange;
    from?: Date | string;
    to?: Date | string;
    forceRefresh?: boolean;
} = {}): Promise<TrackerWithStats[]> {
    const normalizedRange = normalizeQueryRange(range);
    const cacheKey = trackersWithStatsKey({ range, from, to });
    if (!forceRefresh) {
        const cached = queryCache.get<TrackerWithStats[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const params: Record<string, string> = { include_stats: "true" };
        if (normalizedRange) {
            params.range = normalizedRange;
        }
        if (from) params.from = from instanceof Date ? from.toISOString() : from;
        if (to) params.to = to instanceof Date ? to.toISOString() : to;

        const { data: raw } = await api.get<TrackerWithStatsDTO[]>("/trackers", { params });
        if (!raw || !Array.isArray(raw)) return [];
        const parsed = raw.map(parseTrackerWithStats);
        queryCache.set(cacheKey, parsed, 180_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch trackers", error);
        throw error
    }
}

export async function getTracker(id: number, forceRefresh = false): Promise<Tracker> {
    const cacheKey = `tracker:${id}`;
    if (!forceRefresh) {
        const cached = queryCache.get<Tracker>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<TrackerDTO>(`/trackers/${id}`);
        const parsed = parseTracker(data);
        queryCache.set(cacheKey, parsed, 180_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch tracker", error);
        throw error;
    }
}

export async function getTrackerWithStats(
    id: number,
    { range = "1w", forceRefresh = false }: { range?: QueryRange; forceRefresh?: boolean } = {}
): Promise<TrackerWithStats> {
    const normalizedRange = normalizeQueryRange(range);
    const cacheKey = `tracker_stats:${id}:${normalizedRange}`;
    if (!forceRefresh) {
        const cached = queryCache.get<TrackerWithStats>(cacheKey);
        if (cached) return cached;
    }
    try {
        const params: Record<string, string> = { include_stats: "true" };
        if (normalizedRange) params.range = normalizedRange;
        const { data } = await api.get<TrackerWithStatsDTO>(`/trackers/${id}`, { params });
        const parsed = parseTrackerWithStats(data);
        queryCache.set(cacheKey, parsed, 180_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch tracker stats", error);
        throw error;
    }
}

export async function getTrackerData(
    id: number,
    params: Partial<GetDataRequest>,
    forceRefresh = false
): Promise<TrackerDataPoint[]> {
    const queryParams = {
        resolution: params.resolution || "auto",
        from: params.from instanceof Date ? params.from.toISOString() : params.from,
        to: params.to instanceof Date ? params.to.toISOString() : params.to,
        source: params.source,
    };
    const cacheKey = `tracker_data:${id}:${JSON.stringify(queryParams)}`;
    if (!forceRefresh) {
        const cached = queryCache.get<TrackerDataPoint[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<TrackerDataPointDTO[]>(`/trackers/${id}/data`, { params: queryParams });
        if (!data || !Array.isArray(data)) {
            return [];
        }
        const parsed = data.map(parseTrackerData);
        queryCache.set(cacheKey, parsed, 180_000);
        return parsed;
    } catch (error) {
        console.error("failed to fetch data", error);
        throw error;
    }
}

export async function addTracker(trackerRequest: CreateTrackerInput): Promise<Tracker> {
    try {
        const payload = {
            name: trackerRequest.name,
            url: trackerRequest.url,
            slug: trackerRequest.slug,
            is_active: trackerRequest.is_active,
            join_date: trackerRequest.join_date
                ? (trackerRequest.join_date instanceof Date
                    ? trackerRequest.join_date.toISOString()
                    : new Date(trackerRequest.join_date).toISOString())
                : null,
        }
        const { data } = await api.post<TrackerDTO>(`/trackers`, payload)
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        return parseTracker(data)
    } catch (error) {
        console.error("failed to add tracker", error)
        throw error
    }
}

export async function updateTracker(id: number, trackerRequest: UpdateTrackerInput): Promise<void> {
    try {
        // The server rejects unknown fields, so copy only the ones it accepts
        // rather than spreading whatever object the caller passed in.
        const payload = {
            name: trackerRequest.name,
            url: trackerRequest.url,
            current_user_group_id: trackerRequest.current_user_group_id,
            is_active: trackerRequest.is_active,
            join_date: trackerRequest.join_date instanceof Date
                ? trackerRequest.join_date.toISOString()
                : trackerRequest.join_date,
        }
        await api.patch(`/trackers/${id}`, payload)
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        queryCache.invalidate(`tracker:${id}`);
        queryCache.invalidate(`tracker_stats:${id}`);
        queryCache.invalidate(`tracker_data:${id}`);
        queryCache.invalidate("all_targets");
        queryCache.invalidate(`tracker_targets:${id}`);
        queryCache.invalidate(`tracker_progression:${id}`);
    } catch (error) {
        console.error("failed to update tracker", error)
        throw error
    }
}

export async function deleteTracker(id: number): Promise<void> {
    try {
        await api.delete(`/trackers/${id}`)
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        queryCache.invalidate(`tracker:${id}`);
        queryCache.invalidate(`tracker_stats:${id}`);
        queryCache.invalidate(`tracker_data:${id}`);
        queryCache.invalidate("all_targets");
        queryCache.invalidate(`tracker_targets:${id}`);
        queryCache.invalidate(`tracker_progression:${id}`);
        queryCache.invalidate("datapoints");
        queryCache.invalidate("datapoints_count");
    } catch (error) {
        console.error("failed to delete tracker", error)
        throw error
    }
}

const credentialFailureMessages: Record<CredentialTestFailureReason, string> = {
    rejected: "The tracker rejected these credentials. Check your key or login details.",
    invalid: "Enter a password, API key or cookies.",
    unreachable: "Couldn't reach the tracker. Try again later.",
    not_found: "Tracker not found.",
    error: "Something went wrong with the credentials.",
}

// Both credential endpoints use the same status codes.
function credentialFailureReason(error: unknown): CredentialTestFailureReason {
    if (!isAxiosError(error)) return "error"
    switch (error.response?.status) {
        case 400:
            return "invalid"
        case 422:
            return "rejected"
        case 404:
            return "not_found"
        case 502:
            return "unreachable"
        default:
            return "error"
    }
}

function credentialFailure(error: unknown): CredentialTestResult {
    const reason = credentialFailureReason(error)
    return { ok: false, reason, message: credentialFailureMessages[reason] }
}

// Tests credentials against the live tracker. Fields left out are filled from
// the stored credentials. Expected failures come back as a result rather than
// being thrown, so the UI can show a specific message for each reason.
export async function testCredentials(id: number, credentials: UpdateCredentialsInput = {}): Promise<CredentialTestResult> {
    try {
        await api.post(`/trackers/${id}/credentials/test`, credentials)
        return { ok: true }
    } catch (error) {
        return credentialFailure(error)
    }
}

export async function getCredentials(id: number): Promise<Credentials> {
    try {
        const { data } = await api.get<Credentials>(`/trackers/${id}/credentials`)
        return data
    } catch (error) {
        console.error("failed to fetch credentials", error)
        throw error
    }
}

// Saving runs the same live test on the server first, so it fails the same ways
// testCredentials does and returns the same result shape.
export async function updateCredentials(id: number, credentialsRequest: UpdateCredentialsInput): Promise<CredentialTestResult> {
    try {
        await api.patch(`/trackers/${id}/credentials`, credentialsRequest)
        return { ok: true }
    } catch (error) {
        return credentialFailure(error)
    }
}

export async function getDefinitions(forceRefresh = false): Promise<DefinitionDTO[]> {
    const cacheKey = "definitions:all";
    if (!forceRefresh) {
        const cached = queryCache.get<DefinitionDTO[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<DefinitionDTO[]>("/definitions")
        const defs = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, defs, 60_000);
        return defs;
    } catch (error) {
        console.error("failed to fetch definitions", error)
        throw error
    }
}

export async function getTrackerActions(id: number, forceRefresh = false): Promise<TrackerAction[]> {
    const cacheKey = `tracker_actions:${id}`;
    if (!forceRefresh) {
        const cached = queryCache.get<TrackerAction[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<TrackerAction[] | null>(`/trackers/${id}/actions`)
        const actions = Array.isArray(data) ? data : []
        queryCache.set(cacheKey, actions, 300_000);
        return actions;
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) {
            queryCache.set(cacheKey, [], 300_000);
            return []
        }
        console.error("failed to fetch tracker actions", error)
        throw error
    }
}

export async function performTrackerAction(id: number, actionId: string): Promise<void> {
    try {
        await api.post("/actions/execute", {
            action_type: "tracker",
            action_target: actionId,
            action_payload: {
                tracker_id: String(id),
            },
        })
        queryCache.invalidate(`tracker:${id}`);
        queryCache.invalidate(`tracker_stats:${id}`);
        queryCache.invalidate(`tracker_data:${id}`);
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
    } catch (error) {
        console.error("failed to perform tracker action", error)
        throw error
    }
}

