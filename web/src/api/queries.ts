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
import { getQuiCredentials, getQuiGroups, getTrackerQui } from "./qui";
import { getAllIndexers, getImportCandidates, getProwlarrCredentials, getSyncProfiles, getTrackerIndexers } from "./prowlarr";
import { getDefinitions } from "./definitions";
import { getAllTrackerEvents, getTrackerEvents } from "./trackerEvents";
import { getDataPointsCount, listDataPoints } from "./datapoints";
import { fetchAllDataPoints, fetchSourceDataPointCounts } from "./analytics";
import { getGeneralSettingDefaults, getGeneralSettings, getWebhooks } from "./settings";
import { getJobs } from "./jobs";
import { getUserscripts } from "./userscripts";
import { getChangelog, getInfo, getVersion } from "./system";
import { getAuthStatus, getMe } from "./auth";
import { listApiKeys, listKeyScopes } from "./apiKeys";
import { getJoinable, getPathwaysStatus, getPathwayTracker, getPathwayTrackers, getRoutesTo } from "./pathways";
import { presetRangeStart } from "../utils/ranges";
import { isCustomRange, trackerChartWindow, type TrackerWindow } from "../utils/trackerChart";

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
        stats: (slug: string, trackerWindow: TrackerWindow) =>
            queryOptions({
                queryKey: queryKeys.tracker.stats(slug, trackerWindow),
                queryFn: () => getTrackerWithStats(slug, isCustomRange(trackerWindow) ? trackerWindow : { range: trackerWindow }),
                retry: retryUnlessNotFound,
            }),
        // The window ends when the fetch runs, so a refetch moves it up to now.
        data: (slug: string, trackerWindow: TrackerWindow, resolution: Resolution = "auto") =>
            queryOptions({
                queryKey: queryKeys.tracker.data(slug, trackerWindow, resolution),
                queryFn: () => getTrackerData(slug, { resolution, ...trackerChartWindow(trackerWindow, new Date()) }),
            }),
        sources: (slug: string) => queryOptions({ queryKey: queryKeys.tracker.sources(slug), queryFn: () => getSources(slug) }),
        actions: (slug: string) => queryOptions({ queryKey: queryKeys.tracker.actions(slug), queryFn: () => getTrackerActions(slug) }),
        automations: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.automations(slug), queryFn: () => getTrackerAutomations(slug) }),
        progression: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.progression(slug), queryFn: () => getTrackerProgression(slug) }),
        groupEvents: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.groupEvents(slug), queryFn: () => getTrackerGroupEvents(slug) }),
        targets: (slug: string) => queryOptions({ queryKey: queryKeys.tracker.targets(slug), queryFn: () => getTrackerTargets(slug) }),
        // Null when the tracker isn't linked to qui.
        qui: (slug: string) => queryOptions({ queryKey: queryKeys.tracker.qui(slug), queryFn: () => getTrackerQui(slug) }),
        // Null when nothing has been saved yet.
        credentials: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.credentials(slug), queryFn: () => getCredentials(slug) }),
        prowlarrIndexers: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.prowlarrIndexers(slug), queryFn: () => getTrackerIndexers(slug) }),
        trackerEvents: (slug: string) =>
            queryOptions({ queryKey: queryKeys.tracker.trackerEvents(slug), queryFn: () => getTrackerEvents(slug) }),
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

    // Every tracker's freeleech events, newest start first.
    trackerEvents: {
        list: () => queryOptions({ queryKey: queryKeys.trackerEvents.list(), queryFn: () => getAllTrackerEvents() }),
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
        changelog: () => queryOptions({ queryKey: queryKeys.system.changelog(), queryFn: () => getChangelog() }),
        // Fixed when the server starts.
        info: () => queryOptions({ queryKey: queryKeys.system.info(), queryFn: () => getInfo(), staleTime: Infinity }),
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
        // Read live from Prowlarr. Which ones are already added comes from the
        // trackers list, so importing doesn't change this.
        importCandidates: () =>
            queryOptions({ queryKey: queryKeys.prowlarr.importCandidates(), queryFn: () => getImportCandidates(), staleTime: LIVE_STALE }),
    },

    qui: {
        // A failed check counts as set up, so the integration still shows.
        configured: () =>
            queryOptions({
                queryKey: queryKeys.qui.configured(),
                queryFn: () => getQuiCredentials().then((c) => Boolean(c?.url), () => true),
            }),
        groups: () =>
            queryOptions({ queryKey: queryKeys.qui.groups(), queryFn: () => getQuiGroups(), staleTime: LIVE_STALE }),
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
 * slug is known. The sections only mount once the tracker has loaded, so without
 * this their requests would wait for it. Fresh data isn't fetched again.
 */
export function prefetchTrackerSections(queryClient: QueryClient, slug: string): void {
    void queryClient.prefetchQuery(queries.tracker.sources(slug));
    void queryClient.prefetchQuery(queries.tracker.actions(slug));
    void queryClient.prefetchQuery(queries.tracker.automations(slug));
    void queryClient.prefetchQuery(queries.tracker.progression(slug));
    void queryClient.prefetchQuery(queries.tracker.groupEvents(slug));
    void queryClient.prefetchQuery(queries.tracker.targets(slug));
    void queryClient.prefetchQuery(queries.tracker.trackerEvents(slug));
    // Read from the database, so it's there even without qui: a link left
    // from before qui was disconnected still shows, so it can be removed.
    void queryClient.prefetchQuery(queries.tracker.qui(slug));
    void queryClient.prefetchQuery(queries.qui.configured());
    // These are read through Prowlarr, so they're only asked for once it's set up.
    void queryClient.fetchQuery(queries.prowlarr.configured()).then((configured) => {
        if (!configured) return;
        void queryClient.prefetchQuery(queries.tracker.prowlarrIndexers(slug));
        void queryClient.prefetchQuery(queries.prowlarr.syncProfiles());
    });
}
