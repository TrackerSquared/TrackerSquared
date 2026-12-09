// A period of freeleech on a tracker, from /api/tracker-events. Not to be
// confused with types/events.ts, which is the server's live event stream.

export type TrackerEventKind = "freeleech" | "personal_freeleech";

export type TrackerEventState = "scheduled" | "active" | "ended";

export interface TrackerEvent {
    id: number;
    tracker_slug: string;
    kind: TrackerEventKind;
    state: TrackerEventState;
    starts_at: Date;
    ends_at: Date;
    created_at: Date;
    updated_at: Date;
}

// What a create or edit sends: the server works out the state from the times.
export interface TrackerEventInput {
    kind: TrackerEventKind;
    starts_at: Date;
    ends_at: Date;
}

export const TRACKER_EVENT_KIND_LABELS: Record<TrackerEventKind, string> = {
    freeleech: "Site freeleech",
    personal_freeleech: "Personal freeleech",
};

// The kind alone, where "freeleech" is already said, e.g. on the timeline.
export const TRACKER_EVENT_KIND_SHORT: Record<TrackerEventKind, string> = {
    freeleech: "Site",
    personal_freeleech: "Personal",
};
