import type { GetDataRequest, CreateTrackerInput, QueryRange, Tracker, TrackerDataPoint, TrackerDataPointDTO, TrackerDTO, TrackerStats, TrackerStatsDTO, Credentials, UpdateCredentialsInput, UpdateTrackerInput, TrackerWithStats, TrackerWithStatsDTO, TrackerAction, CredentialTestResult, CredentialTestFailureReason, ResponseWarning } from "../types/tracker"
import apiClient, { isAxiosError } from "./client"
import { parseSource } from "./sources"
import { credentialsChanged, trackerActionRan, trackerAdded, trackerChanged, trackerDeleted } from "./invalidation"
import { normalizeQueryRange } from "../utils/ranges"

const api = apiClient;

export function parseTracker(dto: TrackerDTO): Tracker {
    return {
        ...dto,
        join_date: dto.join_date ? new Date(dto.join_date) : null,
        last_sync: new Date(dto.last_sync),
        created_at: new Date(dto.created_at),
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

export async function getTrackers(): Promise<Tracker[]> {
    try {
        const { data: raw } = await api.get<TrackerDTO[]>("/trackers")
        if (!raw || !Array.isArray(raw)) return []
        return raw.map(parseTracker);
    } catch (error) {
        console.error("failed to fetch trackers", error)
        throw error
    }
}


export async function getTrackersWithStats({
    range = "1w",
    from,
    to,
}: {
    range?: QueryRange;
    from?: Date | string;
    to?: Date | string;
} = {}): Promise<TrackerWithStats[]> {
    const normalizedRange = normalizeQueryRange(range);
    try {
        const params: Record<string, string> = { include_stats: "true" };
        if (normalizedRange) {
            params.range = normalizedRange;
        }
        if (from) params.from = from instanceof Date ? from.toISOString() : from;
        if (to) params.to = to instanceof Date ? to.toISOString() : to;

        const { data: raw } = await api.get<TrackerWithStatsDTO[]>("/trackers", { params });
        if (!raw || !Array.isArray(raw)) return [];
        return raw.map(parseTrackerWithStats);
    } catch (error) {
        console.error("failed to fetch trackers", error);
        throw error
    }
}

export async function getTracker(slug: string): Promise<Tracker> {
    try {
        const { data } = await api.get<TrackerDTO>(`/trackers/${slug}`);
        return parseTracker(data);
    } catch (error) {
        console.error("failed to fetch tracker", error);
        throw error;
    }
}

// Takes the tracker's slug or its slug: the server resolves either. A `from`
// replaces the range, running to `to`, or to now without one.
export async function getTrackerWithStats(
    idOrSlug: number | string,
    { range = "1w", from, to }: { range?: QueryRange; from?: Date; to?: Date | null } = {}
): Promise<TrackerWithStats> {
    const normalizedRange = normalizeQueryRange(range);
    try {
        const params: Record<string, string> = { include_stats: "true" };
        if (from) {
            params.from = from.toISOString();
            if (to) params.to = to.toISOString();
        } else if (normalizedRange) {
            params.range = normalizedRange;
        }
        const { data } = await api.get<TrackerWithStatsDTO>(`/trackers/${encodeURIComponent(idOrSlug)}`, { params });
        return parseTrackerWithStats(data);
    } catch (error) {
        console.error("failed to fetch tracker stats", error);
        throw error;
    }
}

export async function getTrackerData(
    slug: string,
    params: Partial<GetDataRequest>
): Promise<TrackerDataPoint[]> {
    const queryParams = {
        resolution: params.resolution || "auto",
        from: params.from instanceof Date ? params.from.toISOString() : params.from,
        to: params.to instanceof Date ? params.to.toISOString() : params.to,
        source: params.source,
    };
    try {
        const { data } = await api.get<TrackerDataPointDTO[]>(`/trackers/${slug}/data`, { params: queryParams });
        if (!data || !Array.isArray(data)) {
            return [];
        }
        return data.map(parseTrackerData);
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
            join: trackerRequest.join,
        }
        const { data } = await api.post<TrackerDTO>(`/trackers`, payload)
        trackerAdded();
        return parseTracker(data)
    } catch (error) {
        console.error("failed to add tracker", error)
        throw error
    }
}

export async function updateTracker(slug: string, trackerRequest: UpdateTrackerInput): Promise<void> {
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
            join: trackerRequest.join,
        }
        await api.patch(`/trackers/${slug}`, payload)
        trackerChanged(slug);
    } catch (error) {
        console.error("failed to update tracker", error)
        throw error
    }
}

export async function deleteTracker(slug: string): Promise<void> {
    try {
        await api.delete(`/trackers/${slug}`)
        trackerDeleted(slug);
    } catch (error) {
        console.error("failed to delete tracker", error)
        throw error
    }
}

const credentialFailureMessages: Record<CredentialTestFailureReason, string> = {
    rejected: "The tracker rejected these credentials. Check your key or login details.",
    invalid: "Enter an API key.",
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
// being thrown, so the UI can show a specific message for each reason. A pass can
// still carry warnings for mapped fields the tracker didn't provide.
export async function testCredentials(slug: string, credentials: UpdateCredentialsInput = {}): Promise<CredentialTestResult> {
    try {
        // No client timeout: a definition with several steps waits between
        // requests on the server, which bounds each request itself.
        const { data } = await api.post<{ warnings?: ResponseWarning[] | null }>(`/trackers/${slug}/credentials/test`, credentials, { timeout: 0 })
        const warnings = Array.isArray(data?.warnings) ? data.warnings : []
        return { ok: true, warnings }
    } catch (error) {
        return credentialFailure(error)
    }
}

// Only masked values come back. Null when nothing has been saved yet (404).
export async function getCredentials(slug: string): Promise<Credentials | null> {
    try {
        const { data } = await api.get<Credentials>(`/trackers/${slug}/credentials`)
        return data
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) return null
        console.error("failed to fetch credentials", error)
        throw error
    }
}

// Saving runs the same live test on the server first, so it fails the same ways
// testCredentials does and returns the same result shape.
export async function updateCredentials(slug: string, credentialsRequest: UpdateCredentialsInput): Promise<CredentialTestResult> {
    try {
        // No client timeout, as for testCredentials.
        await api.patch(`/trackers/${slug}/credentials`, credentialsRequest, { timeout: 0 })
        credentialsChanged(slug);
        // Saving doesn't report field warnings; Test does.
        return { ok: true, warnings: [] }
    } catch (error) {
        return credentialFailure(error)
    }
}

export async function getTrackerActions(slug: string): Promise<TrackerAction[]> {
    try {
        const { data } = await api.get<TrackerAction[] | null>(`/trackers/${slug}/actions`)
        const actions = Array.isArray(data) ? data : []
        return actions;
    } catch (error) {
        if (isAxiosError(error) && error.response?.status === 404) {
            return []
        }
        console.error("failed to fetch tracker actions", error)
        throw error
    }
}

export async function performTrackerAction(slug: string, actionId: string): Promise<void> {
    try {
        await api.post("/actions/execute", {
            action_type: "tracker",
            action_target: actionId,
            action_payload: {
                tracker_slug: String(slug),
            },
        })
        trackerActionRan(slug);
    } catch (error) {
        console.error("failed to perform tracker action", error)
        throw error
    }
}

