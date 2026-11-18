import type { QueryRange, Resolution } from "../types/tracker";
import type { RouteFilters } from "../types/pathways.ts";
import { normalizeQueryRange } from "../utils/ranges.ts";
import { trackerChartRange } from "../utils/trackerChart.ts";
import { joinableFiltersToParams, routeFiltersToParams } from "../utils/pathwayFilters.ts";

/**
 * Every query key in the app, in one place.
 *
 * Keys are arrays that run from general to specific, so invalidating a prefix
 * reaches everything under it: `queryKeys.trackers.all` covers the tracker list
 * and every trackers-with-stats range. Anything that belongs to one tracker
 * lives under `["tracker", id, kind, ...]`, so it can be invalidated per tracker,
 * per kind, or both (see invalidation.ts).
 *
 * Keys name what was asked for, never the time it was asked: a range is keyed
 * by its name and the fetch works out its timestamps when it runs.
 */

type Bound = Date | string | undefined;
const iso = (d: Bound) => (d instanceof Date ? d.toISOString() : d ?? "");

/** The kinds of query kept under `["tracker", id, kind]`. */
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
    | "prowlarr_indexers";

const trackerKey = <K extends TrackerQueryKind>(id: number, kind: K) => ["tracker", id, kind] as const;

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
        // A tracker looked up by slug, for a tracker page whose id isn't known yet.
        bySlug: (slug: string, range: QueryRange) =>
            ["trackers", "by_slug", slug.trim().toLowerCase(), normalizeQueryRange(range)] as const,
    },

    tracker: {
        all: ["tracker"] as const,
        one: (id: number) => ["tracker", id] as const,
        stats: (id: number, range: QueryRange) => [...trackerKey(id, "stats"), normalizeQueryRange(range)] as const,
        data: (id: number, range: QueryRange, resolution: Resolution = "auto") =>
            [...trackerKey(id, "data"), trackerChartRange(range), resolution] as const,
        sources: (id: number) => trackerKey(id, "sources"),
        actions: (id: number) => trackerKey(id, "actions"),
        automations: (id: number) => trackerKey(id, "automations"),
        progression: (id: number) => trackerKey(id, "progression"),
        groupEvents: (id: number) => trackerKey(id, "group_events"),
        targets: (id: number) => trackerKey(id, "targets"),
        qui: (id: number) => trackerKey(id, "qui"),
        credentials: (id: number) => trackerKey(id, "credentials"),
        prowlarrIndexers: (id: number) => trackerKey(id, "prowlarr_indexers"),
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
    },

    qui: {
        all: ["qui"] as const,
        status: () => ["qui", "status"] as const,
        configured: () => ["qui", "configured"] as const,
        configurations: () => ["qui", "configurations"] as const,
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
