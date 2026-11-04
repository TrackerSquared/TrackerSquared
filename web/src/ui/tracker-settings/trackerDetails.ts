import type { CreateTrackerInput, Definition, Tracker, UpdateTrackerInput } from "../../types/tracker";

// The editable identity of a tracker, as held by the details form.
export interface TrackerDetailsValue {
    // The chosen definition; also becomes the tracker's slug.
    definitionSlug: string;
    name: string;
    url: string;
    joinDate: string; // yyyy-mm-dd, or "" for none
    // With no join date, the server fills it in from the first sync.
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
        autoJoinDate: true,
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
export function toUpdateInput(value: TrackerDetailsValue, includeActive: boolean): UpdateTrackerInput {
    const joinDate = joinDateOf(value);
    return {
        name: value.name.trim(),
        url: value.url.trim(),
        join_date: joinDate ? joinDate.toISOString() : undefined,
        ...(includeActive ? { is_active: value.isActive } : {}),
    };
}

// Definitions already used by a tracker, so a picker can leave them out: a
// tracker's slug is its definition's slug, so each can only be added once.
// `exceptTrackerId` keeps the definition of the tracker being edited (or set
// up) selectable.
export function usedDefinitionSlugs(
    definitions: Pick<Definition, "slug">[],
    trackers: Pick<Tracker, "id" | "slug">[],
    exceptTrackerId?: number
): string[] {
    const used = new Set(
        trackers.filter((t) => t.id !== exceptTrackerId).map((t) => t.slug.toLowerCase())
    );
    return definitions.filter((d) => used.has(d.slug.toLowerCase())).map((d) => d.slug);
}
