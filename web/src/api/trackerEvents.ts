import type { TrackerEvent, TrackerEventInput } from "../types/trackerEvents";
import type { ToDTO } from "../types/tracker";
import apiClient, { isAxiosError } from "./client";
import { trackerEventsChanged } from "./invalidation";
import { toWholeSecondRFC3339 } from "../utils/timezone";

const api = apiClient;

type TrackerEventDTO = ToDTO<TrackerEvent>;

function parseTrackerEvent(dto: TrackerEventDTO): TrackerEvent {
    return {
        ...dto,
        starts_at: new Date(dto.starts_at),
        ends_at: new Date(dto.ends_at),
        created_at: new Date(dto.created_at),
        updated_at: new Date(dto.updated_at),
    };
}

// The body the server accepts, and nothing else: it refuses unknown fields
// and times with fractions of a second.
function toBody(input: TrackerEventInput) {
    return {
        kind: input.kind,
        starts_at: toWholeSecondRFC3339(input.starts_at),
        ends_at: toWholeSecondRFC3339(input.ends_at),
    };
}

const triggerParam = (triggerEvents: boolean) => ({ params: { trigger_events: triggerEvents ? "true" : "false" } });

// Every event across all trackers, newest start first.
export async function getAllTrackerEvents(): Promise<TrackerEvent[]> {
    try {
        const { data } = await api.get<TrackerEventDTO[]>(`/tracker-events`);
        if (!data || !Array.isArray(data)) return [];
        return data.map(parseTrackerEvent);
    } catch (error) {
        console.error("Failed to fetch tracker events", error);
        throw error;
    }
}

// Every event the tracker has had, newest start first.
export async function getTrackerEvents(trackerSlug: string): Promise<TrackerEvent[]> {
    try {
        const { data } = await api.get<TrackerEventDTO[]>(`/trackers/${trackerSlug}/tracker-events`);
        if (!data || !Array.isArray(data)) return [];
        return data.map(parseTrackerEvent);
    } catch (error) {
        console.error("Failed to fetch tracker events for tracker %s", trackerSlug, error);
        throw error;
    }
}

export async function createTrackerEvent(
    trackerSlug: string,
    input: TrackerEventInput,
    triggerEvents: boolean,
): Promise<TrackerEvent> {
    const { data } = await api.post<TrackerEventDTO>(
        `/trackers/${trackerSlug}/tracker-events`,
        toBody(input),
        triggerParam(triggerEvents),
    );
    void trackerEventsChanged(trackerSlug);
    return parseTrackerEvent(data);
}

// Returns the stored event, whose state may have moved on.
export async function updateTrackerEvent(
    trackerSlug: string,
    id: number,
    input: TrackerEventInput,
    triggerEvents: boolean,
): Promise<TrackerEvent> {
    const { data } = await api.put<TrackerEventDTO>(`/tracker-events/${id}`, toBody(input), triggerParam(triggerEvents));
    void trackerEventsChanged(trackerSlug);
    return parseTrackerEvent(data);
}

export async function deleteTrackerEvent(trackerSlug: string, id: number, triggerEvents: boolean): Promise<void> {
    await api.delete(`/tracker-events/${id}`, triggerParam(triggerEvents));
    void trackerEventsChanged(trackerSlug);
}

// A 409: the times overlap another unended event of the same kind, or the
// event changed state while it was being saved.
export function isConflictError(err: unknown): boolean {
    return isAxiosError(err) && err.response?.status === 409;
}
