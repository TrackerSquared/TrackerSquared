import { lazy, type ComponentType } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { queries } from "./api/queries";
import type { QueryRange } from "./types/tracker";
import type { UserSettings as Settings } from "./types/settings";
import { TRACKERS_VIEWS, type TrackersView } from "./components/trackers/metricValues";
import { analyticsRangeParam, presetRangeParam, rangeFromSetting, rangeBoundParam, trackerRangeParam } from "./utils/ranges";
import { oneOfParam } from "./utils/viewState";
import { matchParams } from "./utils/routeParams";

/**
 * Every page, with what it needs before it can show anything useful.
 *
 * Pages load lazily, but each one can be loaded early with `preload()`. All of
 * them are preloaded once the app is idle, and a link's page and data are
 * fetched as soon as the pointer or focus lands on it (NavigationPrefetcher),
 * so by the time it's clicked there's usually nothing left to wait for.
 *
 * `prefetch` warms the queries the page opens with, using the same query
 * options the page uses. It works out the page's default range the way the
 * page does; if the two ever drift apart, the cost is one wasted request.
 * Fresh data isn't fetched again.
 */

interface PrefetchContext {
    queryClient: QueryClient;
    params: Record<string, string | undefined>;
    search: URLSearchParams;
    settings: Settings;
}

export interface AppRoute {
    path: string;
    Page: ComponentType & { preload: () => Promise<unknown> };
    prefetch?: (ctx: PrefetchContext) => void;
}

function lazyPage<M>(load: () => Promise<M>, pick: (module: M) => ComponentType) {
    let loading: Promise<{ default: ComponentType }> | undefined;
    const preload = () =>
        (loading ??= load().then(
            (module) => ({ default: pick(module) }),
            (error) => {
                // A failed download (e.g. offline) can be tried again later.
                loading = undefined;
                throw error;
            }
        ));
    return Object.assign(lazy(preload), { preload });
}

// The range a page shows: the one in its URL, else the settings' default.
function urlRange(search: URLSearchParams, parse: (raw: string) => QueryRange | undefined, fallback: QueryRange) {
    const raw = search.get("range");
    return (raw != null ? parse(raw) : undefined) ?? fallback;
}
const defaultRange = (settings: Settings) => rangeFromSetting(settings.defaultDashboardRange || "1w");

const TRACKERS_VIEW_PARAM = oneOfParam<TrackersView>(TRACKERS_VIEWS);

export const ROUTES: AppRoute[] = [
    {
        path: "/",
        Page: lazyPage(() => import("./pages/Dashboard"), (m) => m.Dashboard),
        prefetch: ({ queryClient, search, settings }) => {
            const range = urlRange(search, presetRangeParam.parse, defaultRange(settings));
            void queryClient.prefetchQuery(queries.trackers.withStats({ range }));
            void queryClient.prefetchQuery(queries.targets.list());
            void queryClient.prefetchQuery(queries.groupEvents.list());
            void queryClient.prefetchQuery(queries.automations.list());
        },
    },
    {
        path: "/trackers",
        Page: lazyPage(() => import("./pages/Trackers"), (m) => m.Trackers),
        prefetch: ({ queryClient, search }) => {
            // Current shows all-time values (see the Trackers page).
            const view = TRACKERS_VIEW_PARAM.parse(search.get("range") ?? "") ?? "current";
            void queryClient.prefetchQuery(queries.trackers.withStats({ range: view === "current" ? "all" : view }));
        },
    },
    {
        path: "/trackers/new",
        Page: lazyPage(() => import("./pages/AddTracker"), (m) => m.AddTracker),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.definitions.list()),
    },
    {
        path: "/trackers/:slug",
        Page: lazyPage(() => import("./pages/TrackerDetail"), (m) => m.TrackerDetail),
        prefetch: ({ queryClient, params, search, settings }) => {
            const range = urlRange(search, trackerRangeParam.parse, defaultRange(settings));
            const bound = (name: string) => rangeBoundParam.parse(search.get(name) ?? "") ?? null;
            const from = bound("from");
            const trackerWindow = from ? { from, to: bound("to") } : range;
            // The slug is all the page needs. The sections' data is left for
            // the page, so sweeping across tracker links stays cheap.
            const slug = params.slug ?? "";
            if (!slug) return;
            void queryClient.prefetchQuery(queries.tracker.stats(slug, trackerWindow));
            void queryClient.prefetchQuery(queries.tracker.data(slug, trackerWindow));
        },
    },
    {
        path: "/datapoints",
        Page: lazyPage(() => import("./pages/Datapoints"), (m) => m.Datapoints),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.trackers.list()),
    },
    {
        path: "/analytics",
        Page: lazyPage(() => import("./pages/Analytics"), (m) => m.Analytics),
        prefetch: ({ queryClient, search, settings }) => {
            // A custom range is too specific to guess; the page loads it.
            if (search.has("from")) return;
            const range = urlRange(search, analyticsRangeParam.parse, rangeFromSetting(settings.defaultDashboardRange));
            void queryClient.prefetchQuery(queries.trackers.withStats({ range }));
            void queryClient.prefetchQuery(queries.trackers.withStats({ range: "1w" }));
            void queryClient.prefetchQuery(queries.analytics.sources({ range }));
        },
    },
    {
        path: "/automations",
        Page: lazyPage(() => import("./pages/Automations"), (m) => m.Automations),
        prefetch: ({ queryClient }) => {
            void queryClient.prefetchQuery(queries.automations.list());
            void queryClient.prefetchQuery(queries.trackers.list());
        },
    },
    {
        path: "/targets",
        Page: lazyPage(() => import("./pages/Targets"), (m) => m.Targets),
        prefetch: ({ queryClient }) => {
            void queryClient.prefetchQuery(queries.targets.list());
            void queryClient.prefetchQuery(queries.trackers.withStats({ range: "1M" }));
        },
    },
    {
        path: "/pathways",
        Page: lazyPage(() => import("./pages/Pathways"), (m) => m.Pathways),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.pathways.trackers()),
    },
    {
        path: "/pathways/routes",
        Page: lazyPage(() => import("./pages/PathwayRoutes"), (m) => m.PathwayRoutes),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.pathways.trackers()),
    },
    {
        path: "/pathways/joinable",
        Page: lazyPage(() => import("./pages/PathwayJoinable"), (m) => m.PathwayJoinable),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.pathways.trackers()),
    },
    {
        path: "/pathways/browse",
        Page: lazyPage(() => import("./pages/PathwayBrowse"), (m) => m.PathwayBrowse),
        prefetch: ({ queryClient }) => void queryClient.prefetchQuery(queries.pathways.trackers()),
    },
    {
        path: "/pathways/tracker/:name",
        Page: lazyPage(() => import("./pages/PathwayTracker"), (m) => m.PathwayTracker),
        prefetch: ({ queryClient, params }) => {
            if (params.name) void queryClient.prefetchQuery(queries.pathways.tracker(params.name));
        },
    },
    {
        path: "/settings",
        Page: lazyPage(() => import("./pages/Settings"), (m) => m.Settings),
    },
    {
        path: "/welcome",
        Page: lazyPage(() => import("./pages/Welcome"), (m) => m.Welcome),
    },
];

export const NotFoundPage = lazyPage(() => import("./pages/NotFound"), (m) => m.NotFound);

// The route a path belongs to, the way <Routes> would pick it (most specific
// first, so /trackers/new isn't taken for a tracker called "new").
export function matchRoute(pathname: string): { route: AppRoute; params: Record<string, string | undefined> } | null {
    let best: { route: AppRoute; params: Record<string, string | undefined>; score: number } | null = null;
    for (const route of ROUTES) {
        const params = matchParams(route.path, pathname);
        if (!params) continue;
        // Static segments beat dynamic ones.
        const score = route.path.split("/").filter((s) => s && !s.startsWith(":")).length;
        if (!best || score > best.score) best = { route, params, score };
    }
    return best && { route: best.route, params: best.params };
}

/** Loads a link's page code and warms its data. Safe to call repeatedly. */
export function prefetchLink(url: URL, ctx: Omit<PrefetchContext, "params" | "search">): void {
    const match = matchRoute(url.pathname);
    if (!match) return;
    match.route.Page.preload().catch(() => {});
    match.route.prefetch?.({ ...ctx, params: match.params, search: url.searchParams });
}

/** Downloads every page's code, so later navigations don't wait on it. */
export function preloadAllPages(): void {
    for (const { Page } of ROUTES) Page.preload().catch(() => {});
    NotFoundPage.preload().catch(() => {});
}
