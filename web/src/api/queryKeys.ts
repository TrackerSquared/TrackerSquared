import type { QueryRange, Resolution } from "../types/tracker";
import type { RouteFilters } from "../types/pathways.ts";
import { normalizeQueryRange } from "../utils/ranges.ts";
import { isCustomRange, trackerChartRange, type TrackerWindow } from "../utils/trackerChart.ts";
import { joinableFiltersToParams, routeFiltersToParams } from "../utils/pathwayFilters.ts";

/**
 * Every query key in the app, in one place.
 *
 * Keys are arrays that run from general to specific, so invalidating a prefix
 * reaches everything under it: `queryKeys.trackers.all` covers the tracker list
 * and every trackers-with-stats range. Anything that belongs to one tracker
 * lives under `["tracker", slug, kind, ...]`, so it can be invalidated per tracker,
 * per kind, or both (see invalidation.ts).
 *
 * Keys name what was asked for, never the time it was asked: a range is keyed
 * by its name and the fetch works out its timestamps when it runs.
 */

type Bound = Date | string | undefined;
const iso = (d: Bound) => (d instanceof Date ? d.toISOString() : d ?? "");

/** The kinds of query kept under `["tracker", slug, kind]`. */
export type TrackerQueryKind =
    | "stats"
    | "data"
    | "sources"
    | "actions"
    | "automations"
    | "progression"
    | "group_events"
    | "targets"
    | "qui"
    | "credentials"
    | "prowlarr_indexers"
    | "tracker_events";

// A preset as its (normalised) name, a custom range as its two bounds.
const windowKey = (trackerWindow: TrackerWindow, preset: (range: QueryRange) => QueryRange): string[] =>
    isCustomRange(trackerWindow) ? [iso(trackerWindow.from), iso(trackerWindow.to ?? undefined)] : [preset(trackerWindow)];

const trackerKey = <K extends TrackerQueryKind>(slug: string, kind: K) => ["tracker", slug, kind] as const;

export interface StatsRange {
    range?: QueryRange;
    from?: Bound;
    to?: Bound;
}

export const queryKeys = {
    trackers: {
        all: ["trackers"] as const,
        list: () => ["trackers", "list"] as const,
        // getTrackersWithStats asks for a week when no range is given, so the key does too.
        withStatsAll: ["trackers", "with_stats"] as const,
        withStats: ({ range = "1w", from, to }: StatsRange = {}) =>
            ["trackers", "with_stats", normalizeQueryRange(range), iso(from), iso(to)] as const,
    },

    tracker: {
        all: ["tracker"] as const,
        one: (slug: string) => ["tracker", slug] as const,
        // A custom range is keyed by its bounds; one without an end runs to
        // whenever the fetch happens.
        stats: (slug: string, trackerWindow: TrackerWindow) =>
            [...trackerKey(slug, "stats"), ...windowKey(trackerWindow, normalizeQueryRange)] as const,
        data: (slug: string, trackerWindow: TrackerWindow, resolution: Resolution = "auto") =>
            [...trackerKey(slug, "data"), ...windowKey(trackerWindow, trackerChartRange), resolution] as const,
        sources: (slug: string) => trackerKey(slug, "sources"),
        actions: (slug: string) => trackerKey(slug, "actions"),
        automations: (slug: string) => trackerKey(slug, "automations"),
        progression: (slug: string) => trackerKey(slug, "progression"),
        groupEvents: (slug: string) => trackerKey(slug, "group_events"),
        targets: (slug: string) => trackerKey(slug, "targets"),
        qui: (slug: string) => trackerKey(slug, "qui"),
        credentials: (slug: string) => trackerKey(slug, "credentials"),
        prowlarrIndexers: (slug: string) => trackerKey(slug, "prowlarr_indexers"),
        trackerEvents: (slug: string) => trackerKey(slug, "tracker_events"),
    },

    automations: {
        all: ["automations"] as const,
        list: () => ["automations", "list"] as const,
    },

    definitions: {
        all: ["definitions"] as const,
        list: () => ["definitions", "list"] as const,
    },

    targets: {
        all: ["targets"] as const,
        list: () => ["targets", "list"] as const,
    },

    groupEvents: {
        all: ["group_events"] as const,
        list: () => ["group_events", "list"] as const,
    },

    trackerEvents: {
        all: ["tracker_events"] as const,
        list: () => ["tracker_events", "list"] as const,
    },

    datapoints: {
        all: ["datapoints"] as const,
        list: (params: object) => ["datapoints", "list", params] as const,
        count: (params: object) => ["datapoints", "count", params] as const,
        fleet: (range: QueryRange) => ["datapoints", "fleet", normalizeQueryRange(range)] as const,
    },

    analytics: {
        all: ["analytics"] as const,
        sources: ({ range, from, to }: StatsRange) =>
            ["analytics", "sources", normalizeQueryRange(range), iso(from), iso(to)] as const,
        trends: ({ range, from, to }: StatsRange, resolution: string) =>
            ["analytics", "trends", normalizeQueryRange(range), iso(from), iso(to), resolution] as const,
        trendsPrevious: ({ range, from, to }: StatsRange, resolution: string) =>
            ["analytics", "trends_previous", normalizeQueryRange(range), iso(from), iso(to), resolution] as const,
    },

    webhooks: {
        all: ["webhooks"] as const,
        list: () => ["webhooks", "list"] as const,
    },

    settings: {
        all: ["settings"] as const,
        general: () => ["settings", "general"] as const,
        generalDefaults: () => ["settings", "general_defaults"] as const,
    },

    jobs: {
        list: () => ["jobs", "list"] as const,
    },

    userscripts: {
        list: () => ["userscripts", "list"] as const,
    },

    system: {
        version: () => ["system", "version"] as const,
        changelog: () => ["system", "changelog"] as const,
        info: () => ["system", "info"] as const,
    },

    // Never persisted (see cacheStorage.ts), so the username and key details
    // aren't saved in the browser.
    auth: {
        status: () => ["auth", "status"] as const,
        me: () => ["auth", "me"] as const,
        keys: () => ["auth", "keys"] as const,
        keyScopes: () => ["auth", "key_scopes"] as const,
    },

    prowlarr: {
        all: ["prowlarr"] as const,
        status: () => ["prowlarr", "status"] as const,
        configured: () => ["prowlarr", "configured"] as const,
        syncProfiles: () => ["prowlarr", "sync_profiles"] as const,
        allIndexers: () => ["prowlarr", "all_indexers"] as const,
        importCandidates: () => ["prowlarr", "import_candidates"] as const,
    },

    qui: {
        all: ["qui"] as const,
        status: () => ["qui", "status"] as const,
        configured: () => ["qui", "configured"] as const,
        groups: () => ["qui", "groups"] as const,
    },

    pathways: {
        all: ["pathways"] as const,
        trackers: () => ["pathways", "trackers"] as const,
        tracker: (name: string) => ["pathways", "tracker", name] as const,
        routes: (to: string, filters: RouteFilters) =>
            ["pathways", "routes", to, routeFiltersToParams(filters).toString()] as const,
        joinable: (filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">) =>
            ["pathways", "joinable", joinableFiltersToParams(filters).toString()] as const,
        status: () => ["pathways", "status"] as const,
    },
};
