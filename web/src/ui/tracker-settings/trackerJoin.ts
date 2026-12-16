import type { JoinMethod, Tracker, TrackerJoin } from "../../types/tracker.ts";
import { takesSource } from "../../utils/join.ts";

// How a tracker was joined, as held by the join fields.
export interface JoinFormValue {
    method: JoinMethod | ""; // "" for not set
    from: string; // a slug, or "" for none
    note: string; // for "other", what it was
}

export const EMPTY_JOIN: JoinFormValue = { method: "", from: "", note: "" };

// Same rule as the server's slugs.
export const JOIN_SLUG = /^[a-z0-9_-]{1,64}$/;

export function joinFormFrom(join: TrackerJoin | null | undefined): JoinFormValue {
    if (!join) return EMPTY_JOIN;
    return { method: join.method ?? "", from: join.from ?? "", note: join.note ?? "" };
}

// What the server stores. Blanks become null: it refuses empty strings, and a
// source only goes with an invite or recruitment.
export function joinToInput(value: JoinFormValue): TrackerJoin {
    const from = value.from.trim();
    const note = value.note.trim();
    return {
        method: value.method || null,
        from: takesSource(value.method) && from ? from : null,
        note: note || null,
    };
}

// Returns an error message, or null when the join can be saved.
export function validateJoin(value: JoinFormValue, selfSlug: string): string | null {
    const { from } = joinToInput(value);
    if (from === null) return null;
    if (!JOIN_SLUG.test(from)) return "The tracker it came through must be a slug: lowercase letters, numbers, - and _.";
    if (from === selfSlug) return "A tracker can't be joined through itself.";
    return null;
}

export function joinChanged(saved: TrackerJoin | null | undefined, value: JoinFormValue): boolean {
    const next = joinToInput(value);
    return (saved?.method ?? null) !== next.method || (saved?.from ?? null) !== next.from || (saved?.note ?? null) !== next.note;
}

export function trackerJoin(tracker: Pick<Tracker, "join">): TrackerJoin {
    return tracker.join ?? { method: null, from: null, note: null };
}
