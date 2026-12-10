import type { Definition, FieldExtractor, ResponseDef, TrackerEventExtractor } from "../types/tracker";
import { TRACKER_EVENT_KIND_LABELS, type TrackerEventKind } from "../types/trackerEvents.ts";

// Whether the server can sync this tracker through its API, which it does when
// the definition lists at least one step.
export function supportsApiSync(def: Pick<Definition, "steps"> | undefined): boolean {
    return (def?.steps?.length ?? 0) > 0;
}

// Whether an API sync reads the join date, so the server can fill it in after
// the first sync. Userscripts may send one too, but they can't be relied on.
export function apiReadsJoinDate(def: Pick<Definition, "steps"> | undefined): boolean {
    return def?.steps?.some((step) => step.response?.join_date) ?? false;
}

// One kind of tracker event in the definition editor. A kind that isn't
// enabled isn't read by the step; its fields are kept so turning it back on
// restores them. Empty text fields mean not set.
export interface TrackerEventFormItem {
    enabled: boolean;
    activePath: string;
    endsAtPath: string;
    format: string;
    location: string;
}

export type TrackerEventsForm = Record<TrackerEventKind, TrackerEventFormItem>;

export const TRACKER_EVENT_KINDS = Object.keys(TRACKER_EVENT_KIND_LABELS) as TrackerEventKind[];

const pathText = (extractor: FieldExtractor | undefined) =>
    Array.isArray(extractor?.path) ? extractor.path.join(", ") : (extractor?.path ?? "");

export function trackerEventsToForm(events: ResponseDef["tracker_events"]): TrackerEventsForm {
    const form = {} as TrackerEventsForm;
    for (const kind of TRACKER_EVENT_KINDS) {
        const extractor = events?.[kind];
        form[kind] = {
            enabled: Boolean(extractor),
            activePath: pathText(extractor?.active),
            endsAtPath: pathText(extractor?.ends_at),
            format: extractor?.ends_at.format ?? "",
            location: extractor?.ends_at.location ?? "",
        };
    }
    return form;
}

// Throws when an enabled kind has no end time path, rather than dropping it.
// Everything else is left to the server to check.
export function formToTrackerEvents(form: TrackerEventsForm, stepName: string): ResponseDef["tracker_events"] {
    const events: NonNullable<ResponseDef["tracker_events"]> = {};
    for (const kind of TRACKER_EVENT_KINDS) {
        const item = form[kind];
        if (!item.enabled) continue;
        const activePath = item.activePath.trim();
        const endsAtPath = item.endsAtPath.trim();
        const format = item.format.trim();
        const location = item.location.trim();
        if (!endsAtPath) {
            throw new Error(`Step '${stepName}': ${TRACKER_EVENT_KIND_LABELS[kind].toLowerCase()} needs an end time path`);
        }
        const extractor: TrackerEventExtractor = { ends_at: { path: endsAtPath } };
        if (format) extractor.ends_at.format = format;
        if (location) extractor.ends_at.location = location;
        if (activePath) extractor.active = { path: activePath };
        events[kind] = extractor;
    }
    return Object.keys(events).length > 0 ? events : undefined;
}
