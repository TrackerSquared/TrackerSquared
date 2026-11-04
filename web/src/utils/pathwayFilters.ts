import type { ExcludableKey, RouteFilters } from "../types/pathways.ts";

// Route search preferences, shared between the URL, localStorage and the
// backend's query params. The URL uses the backend's own param names.

export const EXCLUDABLE_KEYS: ExcludableKey[] = [
    "uploads",
    "upload",
    "seedsize",
    "seeding",
    "bonus_points",
    "ratio",
    "download",
    "average_seedtime",
    "manual",
];

// What each excludable requirement is called in the UI.
export const EXCLUDE_LABELS: Record<ExcludableKey, string> = {
    uploads: "Uploads",
    upload: "Uploaded",
    seedsize: "Seedsize",
    seeding: "Seeding",
    bonus_points: "Bonus Points",
    ratio: "Ratio",
    download: "Download amount",
    average_seedtime: "Avg seedtime",
    manual: "Manual Check",
};

export const DEFAULT_ROUTE_FILTERS: RouteFilters = {
    exclude: [],
    activeOnly: false,
    inviteForumsOnly: false,
    avoid: [],
};

const FILTER_PARAMS = ["exclude", "active", "invite_forums_only", "avoid"] as const;

function splitList(value: string | null): string[] {
    if (!value) return [];
    return value
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
}

function isExcludable(key: string): key is ExcludableKey {
    return (EXCLUDABLE_KEYS as string[]).includes(key);
}

// The backend query params for a route search. Defaults are left out.
export function routeFiltersToParams(filters: RouteFilters): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.exclude.length > 0) params.set("exclude", [...filters.exclude].sort().join(","));
    if (filters.activeOnly) params.set("active", "true");
    if (filters.inviteForumsOnly) params.set("invite_forums_only", "true");
    if (filters.avoid.length > 0) params.set("avoid", [...filters.avoid].sort().join(","));
    return params;
}

// The joinable endpoint takes the same params, except exclude.
export function joinableFiltersToParams(filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">): URLSearchParams {
    const params = new URLSearchParams();
    if (filters.activeOnly) params.set("active", "true");
    if (filters.inviteForumsOnly) params.set("invite_forums_only", "true");
    return params;
}

// Whether any filter param is in the URL at all.
export function hasFilterParams(params: URLSearchParams): boolean {
    return FILTER_PARAMS.some((p) => params.has(p));
}

// Reads filters from URL params. Values that make no sense are dropped, since
// the URL may have been typed or edited by hand.
export function routeFiltersFromParams(params: URLSearchParams): RouteFilters {
    return {
        exclude: splitList(params.get("exclude")).filter(isExcludable),
        activeOnly: params.get("active") === "true",
        inviteForumsOnly: params.get("invite_forums_only") === "true",
        avoid: [...new Set(splitList(params.get("avoid")))],
    };
}

// Writes filters into a copy of the URL params, keeping any unrelated ones.
export function applyRouteFiltersToParams(prev: URLSearchParams, filters: RouteFilters): URLSearchParams {
    const next = new URLSearchParams(prev);
    for (const p of FILTER_PARAMS) next.delete(p);
    routeFiltersToParams(filters).forEach((value, key) => next.set(key, value));
    return next;
}

export function countActiveFilters(filters: RouteFilters): number {
    return (
        filters.exclude.length +
        (filters.activeOnly ? 1 : 0) +
        (filters.inviteForumsOnly ? 1 : 0) +
        filters.avoid.length
    );
}

// Parses filters saved to localStorage, ignoring anything malformed.
export function routeFiltersFromJSON(raw: string | null): RouteFilters | null {
    if (!raw) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") return null;
        const p = parsed as Partial<Record<keyof RouteFilters, unknown>>;
        return {
            exclude: Array.isArray(p.exclude) ? p.exclude.filter((k): k is ExcludableKey => typeof k === "string" && isExcludable(k)) : [],
            activeOnly: p.activeOnly === true,
            inviteForumsOnly: p.inviteForumsOnly === true,
            avoid: Array.isArray(p.avoid) ? p.avoid.filter((k): k is string => typeof k === "string" && k !== "") : [],
        };
    } catch {
        return null;
    }
}

// Plain descriptions of the filters in use, for saying why nothing was found.
export function describeRouteFilters(filters: RouteFilters): string[] {
    const out: string[] = [];
    if (filters.exclude.length > 0) {
        out.push(`Avoiding ${filters.exclude.map((k) => EXCLUDE_LABELS[k].toLowerCase()).join(", ")}`);
    }
    if (filters.activeOnly) out.push("Open threads only");
    if (filters.inviteForumsOnly) out.push("Only from trackers where you have invite forum access");
    if (filters.avoid.length > 0) out.push(`Not through ${filters.avoid.join(", ")}`);
    return out;
}
