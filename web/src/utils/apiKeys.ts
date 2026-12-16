import type { ApiKey } from "../types/apiKeys.ts";
import { describeUserAgent } from "./userAgent.ts";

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

// When a userscript key is flagged as probably safe to clear. These are
// frontend choices, not server rules.
// Unused for this long, the script was most likely removed or reinstalled.
export const STALE_AFTER_DAYS = 30;
// Still unused this long after it was made, the install most likely didn't
// finish or the copied link was never used.
export const NEVER_USED_AFTER_DAYS = 1;
// Idle this long while a newer install on the same kind of device is in use,
// the key was most likely replaced by a reinstall. Long enough that a laptop
// used now and then isn't mistaken for one left behind, even when it has the
// same User-Agent as this browser.
export const REPLACED_AFTER_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export type KeyFlag = "replaced" | "probably_replaced" | "never_used" | "stale";

export interface KeyStatus {
    // Why the key can probably be cleared, or null if it looks in use.
    flag: KeyFlag | null;
    // Whether the key belongs to the script installed in this browser.
    thisBrowser: boolean;
}

function lastActivity(key: ApiKey): number {
    return Date.parse(key.last_used ?? key.created_at);
}

// Whole days since the key was last used, or made if it never has been.
export function keyIdleDays(key: ApiKey, now: number): number {
    return Math.floor((now - lastActivity(key)) / DAY_MS);
}

// Only userscript keys are flagged. A hand-made key may be used rarely on
// purpose, so it's never flagged or cleared automatically. `keys` is every
// key, for finding newer installs of the same tracker; `installed` is the key
// the script in this browser reported using for this key's tracker, if any.
function userscriptKeyFlag(key: ApiKey, keys: ApiKey[], installed: ApiKey | undefined, userAgent: string, now: number): KeyFlag | null {
    if (!key.tracker_slug) return null;
    const idleSince = lastActivity(key);
    if (now - idleSince > REPLACED_AFTER_DAYS * DAY_MS) {
        // A browser holds one copy of a script, so another key made by this
        // browser and idle since the installed one was made was replaced.
        if (installed && installed.id !== key.id && key.device === userAgent && idleSince <= Date.parse(installed.created_at)) {
            return "replaced";
        }
        // The device label rather than the raw User-Agent, which changes with
        // every browser update and so differs across a reinstall.
        const device = describeUserAgent(key.device);
        const replaced = keys.some(
            (other) =>
                other.tracker_slug === key.tracker_slug &&
                describeUserAgent(other.device) === device &&
                Date.parse(other.created_at) > Date.parse(key.created_at) &&
                other.last_used !== null &&
                Date.parse(other.last_used) > idleSince,
        );
        if (replaced) return "probably_replaced";
    }
    if (key.last_used === null && now - Date.parse(key.created_at) > NEVER_USED_AFTER_DAYS * DAY_MS) return "never_used";
    if (now - lastActivity(key) > STALE_AFTER_DAYS * DAY_MS) return "stale";
    return null;
}

// A short label for why a key is flagged, for its chip and the clear dialog.
export function keyFlagLabel(flag: KeyFlag, key: ApiKey, now: number): string {
    const days = keyIdleDays(key, now);
    const span = `${days} ${days === 1 ? "day" : "days"}`;
    switch (flag) {
        case "replaced":
            return "Replaced";
        case "probably_replaced":
            return "Probably replaced";
        case "never_used":
            return `Never used in ${span}`;
        case "stale":
            return `Not used in ${span}`;
    }
}

// Every key's status, by id. `installedPrefixes` is the key prefix each script
// installed in this browser reported, by tracker slug; `userAgent` is this
// browser's, the fallback for scripts that don't report a prefix.
export function classifyApiKeys(
    keys: ApiKey[],
    installedPrefixes: Record<string, string>,
    userAgent: string,
    now: number,
): Map<number, KeyStatus> {
    return new Map(
        keys.map((key) => {
            const prefix = key.tracker_slug ? installedPrefixes[key.tracker_slug] : undefined;
            const installed = prefix ? keys.find((k) => k.tracker_slug === key.tracker_slug && k.prefix === prefix) : undefined;
            return [
                key.id,
                {
                    flag: userscriptKeyFlag(key, keys, installed, userAgent, now),
                    thisBrowser: Boolean(key.tracker_slug) && (prefix ? key.prefix === prefix : key.device === userAgent),
                },
            ];
        }),
    );
}

// The trackers whose script in this browser uses a key the server no longer
// has, so everything it sends is rejected. `installedPrefixes` is the key
// prefix each script reported, by tracker slug. `keys` must be the full,
// loaded list: an empty one flags every script.
export function revokedInstalls(keys: ApiKey[], installedPrefixes: Record<string, string>): string[] {
    return Object.entries(installedPrefixes)
        .filter(([slug, prefix]) => !keys.some((k) => k.tracker_slug === slug && k.prefix === prefix))
        .map(([slug]) => slug)
        .sort();
}
