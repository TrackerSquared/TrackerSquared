import type { Tracker } from "../types/tracker";

type Labelled = Pick<Tracker, "name"> & { definition?: { abbr?: string } };

// Short display label: the definition's abbreviation (e.g. "HDT"), else the
// tracker's name. Abbreviations aren't unique, so never use this as a key.
export function trackerLabel(tracker: Labelled): string {
    const abbr = tracker.definition?.abbr?.trim();
    return abbr || tracker.name;
}

// The tracker's own page.
export function trackerPath(tracker: Pick<Tracker, "slug">): string {
    return `/trackers/${encodeURIComponent(tracker.slug)}`;
}

// Finds a tracker by slug. Slugs are compared exactly, as the backend does, so
// /trackers/HD-Torrents is not the tracker hd-torrents.
export function findTrackerBySlug<T extends Pick<Tracker, "slug">>(
    trackers: readonly T[] | null | undefined,
    slug: string | null | undefined
): T | undefined {
    if (!trackers || !slug) return undefined;
    return trackers.find((t) => t.slug === slug);
}

// Whether the tracker's current group gives freeleech, as a permanent perk.
export function hasFreeleechPerk(tracker: Pick<Tracker, "active_unlocks">): boolean {
    return tracker.active_unlocks.includes("freeleech");
}
