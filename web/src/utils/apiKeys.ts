import type { ApiKey } from "../types/apiKeys.ts";

export interface UserscriptKeyGroup {
    slug: string;
    keys: ApiKey[];
}

// Userscript keys by tracker, then every other key. Groups are in slug order,
// and keys newest first within each.
export function groupApiKeys(keys: ApiKey[]): { userscripts: UserscriptKeyGroup[]; other: ApiKey[] } {
    const newestFirst = [...keys].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id);
    const bySlug = new Map<string, ApiKey[]>();
    const other: ApiKey[] = [];
    for (const key of newestFirst) {
        if (key.tracker_slug) {
            const group = bySlug.get(key.tracker_slug) ?? [];
            group.push(key);
            bySlug.set(key.tracker_slug, group);
        } else {
            other.push(key);
        }
    }
    const userscripts = [...bySlug].map(([slug, group]) => ({ slug, keys: group })).sort((a, b) => a.slug.localeCompare(b.slug));
    return { userscripts, other };
}

export interface ScopeArea {
    area: string;
    // Scope names by action, e.g. { read: "data:read", write: "data:write" }.
    scopes: Record<string, string>;
}

const ACTION_ORDER = ["read", "write", "execute"];

function actionRank(action: string): number {
    const i = ACTION_ORDER.indexOf(action);
    return i === -1 ? ACTION_ORDER.length : i;
}

// The server's scopes as a grid for the picker: one row per area ("data" from
// "data:read"), one column per action that any scope uses. A scope with no
// colon is an area of its own with an empty action, so none is dropped.
export function groupScopes(scopes: string[]): { areas: ScopeArea[]; actions: string[] } {
    const byArea = new Map<string, Record<string, string>>();
    const actions = new Set<string>();
    for (const scope of scopes) {
        const colon = scope.indexOf(":");
        const area = colon === -1 ? scope : scope.slice(0, colon);
        const action = colon === -1 ? "" : scope.slice(colon + 1);
        actions.add(action);
        byArea.set(area, { ...byArea.get(area), [action]: scope });
    }
    return {
        areas: [...byArea].map(([area, s]) => ({ area, scopes: s })).sort((a, b) => a.area.localeCompare(b.area)),
        actions: [...actions].sort((a, b) => actionRank(a) - actionRank(b) || a.localeCompare(b)),
    };
}

export type ScopePresetId = "read" | "full" | "ingest";

export interface ScopePreset {
    id: ScopePresetId;
    label: string;
    help: string;
    // The preset's scopes, taken from what the server offers.
    pick: (all: string[]) => string[];
}

// Starting points for the picker. Each just ticks boxes, which stay visible
// and editable, so the key still gets exactly what's ticked.
export const SCOPE_PRESETS: ScopePreset[] = [
    {
        id: "read",
        label: "Read-only",
        help: "View everything except saved credentials. Good for dashboards.",
        pick: (all) => all.filter((s) => s.endsWith(":read") && s !== "credentials:read"),
    },
    {
        id: "ingest",
        label: "Send stats",
        help: "Only send stats for any tracker, as a userscript does.",
        pick: (all) => all.filter((s) => s === "ingest:write"),
    },
    {
        id: "full",
        label: "Full access",
        help: "Everything you can do signed in, including credentials.",
        pick: (all) => [...all],
    },
];

// The preset the ticked scopes exactly match, if any.
export function matchingPreset(selected: ReadonlySet<string>, all: string[]): ScopePresetId | null {
    for (const preset of SCOPE_PRESETS) {
        const scopes = preset.pick(all);
        if (scopes.length > 0 && scopes.length === selected.size && scopes.every((s) => selected.has(s))) return preset.id;
    }
    return null;
}

// A userscript key unused for longer than this is stale: the script was most
// likely removed or reinstalled, which leaves the old key behind. A frontend
// choice, not a server rule.
export const STALE_AFTER_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

// Whole days since the key was last used, or made if it never has been.
export function keyIdleDays(key: ApiKey, now: number): number {
    return Math.floor((now - Date.parse(key.last_used ?? key.created_at)) / DAY_MS);
}

// Only userscript keys go stale. A hand-made key may be used rarely on
// purpose, so it's never flagged or cleared automatically.
export function isStaleUserscriptKey(key: ApiKey, now: number): boolean {
    if (!key.tracker_slug) return false;
    return now - Date.parse(key.last_used ?? key.created_at) > STALE_AFTER_DAYS * DAY_MS;
}
