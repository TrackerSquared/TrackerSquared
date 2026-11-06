import type { QueryKey } from "@tanstack/react-query";

/**
 * What the query cache saves to localStorage, and how, so a reload paints the
 * last known data straight away.
 *
 * Only small, slow-changing data that pages open with is saved. Large lists
 * (data points, charts, trends) would crowd the ~5 MB quota, live state from
 * other services is wrong by the time it's read back, and anything that could
 * hold a secret (credentials, webhook URLs) never leaves memory.
 */
export function shouldPersist(queryKey: QueryKey): boolean {
    const [root, second, kind] = queryKey;
    switch (root) {
        case "trackers":
        case "automations":
        case "definitions":
        case "targets":
        case "group_events":
        case "settings":
        case "userscripts":
        case "system":
            return true;
        case "tracker":
            return kind === "stats" || kind === "sources" || kind === "progression" || kind === "group_events" || kind === "targets";
        case "analytics":
            return second === "sources";
        case "pathways":
            return second === "status";
        default:
            return false;
    }
}

// JSON turns a Date into a string, and the app reads its dates with
// .getTime() and friends, so dates are tagged on the way out and rebuilt on
// the way in.
const DATE_TAG = "__date";

export function serializeCache(value: unknown): string {
    return JSON.stringify(value, function (this: Record<string, unknown>, key, encoded: unknown) {
        // `encoded` has already been through Date.toJSON; the holder still has the Date.
        const raw = this[key];
        if (raw instanceof Date) return { [DATE_TAG]: Number.isNaN(raw.getTime()) ? null : raw.toISOString() };
        return encoded;
    });
}

export function deserializeCache<T>(text: string): T {
    return JSON.parse(text, (_key, value: unknown) => {
        if (value && typeof value === "object" && DATE_TAG in value && Object.keys(value).length === 1) {
            const iso = (value as Record<string, unknown>)[DATE_TAG];
            return new Date(typeof iso === "string" ? iso : NaN);
        }
        return value;
    }) as T;
}
