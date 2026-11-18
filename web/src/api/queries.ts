import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { retryUnlessNotFound } from "./client";
import type { QueryRange, Resolution } from "../types/tracker";
import type { DataPointFilterParams } from "../types/datapoints";
import type { RouteFilters } from "../types/pathways";
import { queryKeys, type StatsRange } from "./queryKeys";
import { getCredentials, getTrackerActions, getTrackerData, getTrackers, getTrackersWithStats, getTrackerWithStats } from "./tracker";
import { getSources } from "./sources";
import { getAutomations, getTrackerAutomations } from "./automation";
import { getAllGroupEvents, getAllTargets, getTrackerGroupEvents, getTrackerProgression, getTrackerTargets } from "./progression";
import { getQuiConfigurations, getQuiCredentials, getTrackerQui } from "./qui";
import { getAllIndexers, getProwlarrCredentials, getSyncProfiles, getTrackerIndexers } from "./prowlarr";
import { getDefinitions } from "./definitions";
import { getDataPointsCount, listDataPoints } from "./datapoints";
import { fetchAllDataPoints, fetchSourceDataPointCounts } from "./analytics";
import { getGeneralSettingDefaults, getGeneralSettings, getWebhooks } from "./settings";
import { getJobs } from "./jobs";
import { getUserscripts } from "./userscripts";
import { getVersion } from "./system";
import { getAuthStatus, getMe } from "./auth";
import { listApiKeys, listKeyScopes } from "./apiKeys";
import { getJoinable, getPathwaysStatus, getPathwayTracker, getPathwayTrackers, getRoutesTo } from "./pathways";
import { presetRangeStart } from "../utils/ranges";
import { trackerChartWindow } from "../utils/trackerChart";

/**
 * Every query the app runs: its key, its fetch, and how long its data stays
 * fresh. Components call `useQuery(queries.x(...))`, adding per-use options
 * such as `enabled` or `placeholderData` by spreading:
 * `useQuery({ ...queries.x(), enabled })`. Prefetching uses the same objects,
 * so a prefetch always fills the entry the page will read.
 *
 * Keys come from queryKeys.ts. A fetch that covers "the last week" works out
 * its timestamps when it runs, so the key never changes with the clock.
 *
 * Queries without a staleTime use the client default (3 minutes).
 */

// Rarely changes, and comes from a downloaded dataset.
const PATHWAYS_DATASET_STALE = 300_000;
// Depends on the user's own progress.
const PATHWAYS_PROGRESS_STALE = 60_000;
// Reflects live state on another service.
const LIVE_STALE = 30_000;

// A preset range, or a custom one from `from` to `to` (or to now).
type DateRange = { range: QueryRange; from?: Date; to?: Date };

export const queries = {
    trackers: {
        list: () => queryOptions({ queryKey: queryKeys.trackers.list(), queryFn: () => getTrackers() }),
        withStats: (range: StatsRange = {}) =>
            queryOptions({ queryKey: queryKeys.trackers.withStats(range), queryFn: () => getTrackersWithStats(range) }),
    },

    tracker: {
        stats: (id: number, range: QueryRange) =>
            queryOptions({
                queryKey: queryKeys.tracker.stats(id, range),
                queryFn: () => getTrackerWithStats(id, { range }),
                retry: retryUnlessNotFound,
            }),
        // The same tracker and stats, found by slug in one request. The result
        // also fills the by-id entry above, which the page reads from then on.
        statsBySlug: (slug: string, range: QueryRange) =>
            queryOptions({
                queryKey: queryKeys.trackers.bySlug(slug, range),
                queryFn: async ({ client }) => {
                    const result = await getTrackerWithStats(slug.trim(), { range });
                    client.setQueryData(queryKeys.tracker.stats(result.tracker.id, range), result);
                    return result;
                },
                retry: retryUnlessNotFound,
            }),
        // The window ends when the fetch runs, so a refetch moves it up to now.
        data: (id: number, range: QueryRange, resolution: Resolution = "auto") =>
            queryOptions({
                queryKey: queryKeys.tracker.data(id, range, resolution),
                queryFn: () => getTrackerData(id, { resolution, ...trackerChartWindow(range, new Date()) }),
            }),
        sources: (id: number) => queryOptions({ queryKey: queryKeys.tracker.sources(id), queryFn: () => getSources(id) }),
        actions: (id: number) => queryOptions({ queryKey: queryKeys.tracker.actions(id), queryFn: () => getTrackerActions(id) }),
        automations: (id: number) =>
            queryOptions({ queryKey: queryKeys.tracker.automations(id), queryFn: () => getTrackerAutomations(id) }),
        progression: (id: number) =>
            queryOptions({ queryKey: queryKeys.tracker.progression(id), queryFn: () => getTrackerProgression(id) }),
        groupEvents: (id: number) =>
            queryOptions({ queryKey: queryKeys.tracker.groupEvents(id), queryFn: () => getTrackerGroupEvents(id) }),
        targets: (id: number) => queryOptions({ queryKey: queryKeys.tracker.targets(id), queryFn: () => getTrackerTargets(id) }),
        // Null when the tracker isn't linked to qui.
        qui: (id: number) => queryOptions({ queryKey: queryKeys.tracker.qui(id), queryFn: () => getTrackerQui(id) }),
        // Null when nothing has been saved yet.
        credentials: (id: number) =>
            queryOptions({ queryKey: queryKeys.tracker.credentials(id), queryFn: () => getCredentials(id) }),
        prowlarrIndexers: (id: number) =>
            queryOptions({ queryKey: queryKeys.tracker.prowlarrIndexers(id), queryFn: () => getTrackerIndexers(id) }),
    },

    automations: {
        list: () => queryOptions({ queryKey: queryKeys.automations.list(), queryFn: () => getAutomations() }),
    },

    definitions: {
        list: () => queryOptions({ queryKey: queryKeys.definitions.list(), queryFn: () => getDefinitions(), staleTime: 60_000 }),
    },

    targets: {
        list: () => queryOptions({ queryKey: queryKeys.targets.list(), queryFn: () => getAllTargets() }),
    },

    groupEvents: {
        list: () => queryOptions({ queryKey: queryKeys.groupEvents.list(), queryFn: () => getAllGroupEvents() }),
    },

    datapoints: {
        list: (params: DataPointFilterParams) =>
            queryOptions({ queryKey: queryKeys.datapoints.list(params), queryFn: () => listDataPoints(params) }),
        // Null when the count can't be loaded; the table still works without it.
        count: (params: DataPointFilterParams) =>
            queryOptions({
                queryKey: queryKeys.datapoints.count(params),
                queryFn: () => getDataPointsCount(params).catch(() => null),
            }),
        // The whole fleet's points for a dashboard range. The start is worked
        // out when the fetch runs, as now minus the range, the way the server
        // works out where its stats start. So this needn't wait for the stats.
        fleet: (range: QueryRange, resolution: Resolution) =>
            queryOptions({
                queryKey: queryKeys.datapoints.fleet(range),
                queryFn: () => listDataPoints({ resolution, from: presetRangeStart(range, new Date()), limit: 5000 }),
            }),
    },

    analytics: {
        // Current has no start, so its count covers everything.
        sources: (range: DateRange) =>
            queryOptions({
                queryKey: queryKeys.analytics.sources(range),
                queryFn: () => fetchSourceDataPointCounts(range.from ?? presetRangeStart(range.range, new Date()), range.to),
            }),
        trends: (range: DateRange, resolution: string) =>
            queryOptions({
                queryKey: queryKeys.analytics.trends(range, resolution),
                queryFn: () =>
                    fetchAllDataPoints({ from: range.from ?? presetRangeStart(range.range, new Date()), to: range.to, resolution }),
            }),
        // The same length of time just before the range.
        trendsPrevious: (range: DateRange, resolution: string, spanMs: number) =>
            queryOptions({
                queryKey: queryKeys.analytics.trendsPrevious(range, resolution),
                queryFn: () => {
                    const end = range.from ?? new Date(Date.now() - spanMs);
                    return fetchAllDataPoints({ from: new Date(end.getTime() - spanMs), to: end, resolution });
                },
            }),
    },

    webhooks: {
        list: () => queryOptions({ queryKey: queryKeys.webhooks.list(), queryFn: () => getWebhooks() }),
    },

    settings: {
        general: () => queryOptions({ queryKey: queryKeys.settings.general(), queryFn: () => getGeneralSettings() }),
        generalDefaults: () =>
            queryOptions({ queryKey: queryKeys.settings.generalDefaults(), queryFn: () => getGeneralSettingDefaults() }),
    },

    jobs: {
        list: () => queryOptions({ queryKey: queryKeys.jobs.list(), queryFn: () => getJobs(), staleTime: LIVE_STALE }),
    },

    userscripts: {
        // They only change with a new build, and every tracker row asks about them.
        list: () => queryOptions({ queryKey: queryKeys.userscripts.list(), queryFn: () => getUserscripts(), staleTime: 600_000 }),
    },

    system: {
        version: () => queryOptions({ queryKey: queryKeys.system.version(), queryFn: () => getVersion() }),
    },

    auth: {
        // Asked each time the sign-in screen opens, since setup may have
        // happened elsewhere since.
        status: () => queryOptions({ queryKey: queryKeys.auth.status(), queryFn: () => getAuthStatus(), staleTime: 0 }),
        // Only changes on login, which starts from an empty cache anyway.
        me: () => queryOptions({ queryKey: queryKeys.auth.me(), queryFn: () => getMe(), staleTime: Infinity }),
        // Last-used times move whenever a script syncs, so always ask again.
        keys: () => queryOptions({ queryKey: queryKeys.auth.keys(), queryFn: () => listApiKeys(), staleTime: 0 }),
        // Fixed by the server build.
        keyScopes: () => queryOptions({ queryKey: queryKeys.auth.keyScopes(), queryFn: () => listKeyScopes(), staleTime: Infinity }),
    },

    prowlarr: {
        // A failed check counts as set up, so the integration still shows.
        configured: () =>
            queryOptions({
                queryKey: queryKeys.prowlarr.configured(),
                queryFn: () => getProwlarrCredentials().then((c) => Boolean(c?.url), () => true),
            }),
        syncProfiles: () => queryOptions({ queryKey: queryKeys.prowlarr.syncProfiles(), queryFn: () => getSyncProfiles() }),
        allIndexers: () =>
            queryOptions({ queryKey: queryKeys.prowlarr.allIndexers(), queryFn: () => getAllIndexers(), staleTime: LIVE_STALE }),
    },

    qui: {
        // A failed check counts as set up, so the integration still shows.
        configured: () =>
            queryOptions({
                queryKey: queryKeys.qui.configured(),
                queryFn: () => getQuiCredentials().then((c) => Boolean(c?.url), () => true),
            }),
        configurations: () =>
            queryOptions({ queryKey: queryKeys.qui.configurations(), queryFn: () => getQuiConfigurations(), staleTime: LIVE_STALE }),
    },

    pathways: {
        trackers: () =>
            queryOptions({ queryKey: queryKeys.pathways.trackers(), queryFn: () => getPathwayTrackers(), staleTime: PATHWAYS_DATASET_STALE }),
        // Null when the tracker isn't in the dataset.
        tracker: (name: string) =>
            queryOptions({ queryKey: queryKeys.pathways.tracker(name), queryFn: () => getPathwayTracker(name), staleTime: PATHWAYS_PROGRESS_STALE }),
        routes: (to: string, filters: RouteFilters) =>
            queryOptions({ queryKey: queryKeys.pathways.routes(to, filters), queryFn: () => getRoutesTo(to, filters), staleTime: PATHWAYS_PROGRESS_STALE }),
        joinable: (filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">) =>
            queryOptions({ queryKey: queryKeys.pathways.joinable(filters), queryFn: () => getJoinable(filters), staleTime: PATHWAYS_PROGRESS_STALE }),
        // Null when the dataset hasn't been loaded.
        status: () =>
            queryOptions({ queryKey: queryKeys.pathways.status(), queryFn: () => getPathwaysStatus(), staleTime: PATHWAYS_DATASET_STALE }),
    },
};

/**
 * Starts every query the tracker page's sections run, as soon as the tracker's
 * id is known. The sections only mount once the tracker has loaded, so without
 * this their requests would wait for it. Fresh data isn't fetched again.
 */
export function prefetchTrackerSections(queryClient: QueryClient, id: number): void {
    void queryClient.prefetchQuery(queries.tracker.sources(id));
    void queryClient.prefetchQuery(queries.tracker.actions(id));
    void queryClient.prefetchQuery(queries.tracker.automations(id));
    void queryClient.prefetchQuery(queries.tracker.progression(id));
    void queryClient.prefetchQuery(queries.tracker.groupEvents(id));
    void queryClient.prefetchQuery(queries.tracker.targets(id));
    void queryClient.prefetchQuery(queries.tracker.qui(id));
    void queryClient.prefetchQuery(queries.tracker.prowlarrIndexers(id));
    void queryClient.prefetchQuery(queries.prowlarr.syncProfiles());
}
