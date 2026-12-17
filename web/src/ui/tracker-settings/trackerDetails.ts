import type { CreateTrackerInput, Definition, Tracker, UpdateTrackerInput } from "../../types/tracker";
import { apiReadsJoinDate } from "../../utils/definitions.ts";

// The editable identity of a tracker, as held by the details form.
export interface TrackerDetailsValue {
    // The chosen definition; also becomes the tracker's slug.
    definitionSlug: string;
    name: string;
    url: string;
    joinDate: string; // yyyy-mm-dd, or "" for none
    // Leave the join date blank for the server to fill in from the first API
    // sync. Only offered when the definition's API reads it.
    autoJoinDate: boolean;
    isActive: boolean;
}

export function detailsFromTracker(tracker: Tracker): TrackerDetailsValue {
    const joinDate = tracker.join_date ? new Date(tracker.join_date).toISOString().split("T")[0] : "";
    return {
        definitionSlug: tracker.slug,
        name: tracker.name,
        url: tracker.url,
        joinDate,
        autoJoinDate: false,
        isActive: tracker.is_active,
    };
}

export function detailsForDefinition(def: Definition | undefined): TrackerDetailsValue {
    return {
        definitionSlug: def?.slug ?? "",
        name: def?.name ?? "",
        url: def?.default_urls?.[0] ?? "",
        joinDate: "",
        autoJoinDate: apiReadsJoinDate(def),
        isActive: true,
    };
}

// Returns an error message, or null when the details can be saved.
export function validateDetails(value: TrackerDetailsValue): string | null {
    if (!value.definitionSlug) return "Choose a tracker.";
    if (!value.name.trim() || !value.url.trim()) return "Tracker name and URL are required.";
    return null;
}

function joinDateOf(value: TrackerDetailsValue): Date | null {
    return value.autoJoinDate || !value.joinDate ? null : new Date(value.joinDate);
}

export function toCreateInput(value: TrackerDetailsValue, isActive: boolean): CreateTrackerInput {
    return {
        name: value.name.trim(),
        url: value.url.trim(),
        slug: value.definitionSlug,
        join_date: joinDateOf(value),
        is_active: isActive,
    };
}

// is_active is left out unless asked for: the wizard keeps the tracker
// inactive until Finish, whatever the toggle says.
// The form only holds the join date as a day, so resending an untouched one
// would reset its time to midnight. Given the details the form was loaded
// from, the join date is only sent when the user changed it.
export function toUpdateInput(value: TrackerDetailsValue, includeActive: boolean, loaded?: TrackerDetailsValue): UpdateTrackerInput {
    const joinDate = loaded && loaded.joinDate === value.joinDate ? null : joinDateOf(value);
    return {
        name: value.name.trim(),
        url: value.url.trim(),
        join_date: joinDate ? joinDate.toISOString() : undefined,
        ...(includeActive ? { is_active: value.isActive } : {}),
    };
}

// Definitions already used by a tracker, so a picker can leave them out: a
// tracker's slug is its definition's slug, so each can only be added once.
// `exceptTrackerSlug` keeps the definition of the tracker being edited (or set
// up) selectable.
export function usedDefinitionSlugs(
    definitions: Pick<Definition, "slug">[],
    trackers: Pick<Tracker, "slug">[],
    exceptTrackerSlug?: string
): string[] {
    const used = new Set(trackers.map((t) => t.slug).filter((slug) => slug !== exceptTrackerSlug));
    return definitions.filter((d) => used.has(d.slug)).map((d) => d.slug);
}
