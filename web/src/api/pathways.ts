import type { FullRoute, PathwaysStatus, PathwayTracker, PathwayTrackerDetail, Route, RouteFilters } from "../types/pathways";
import apiClient, { isAxiosError } from "./client";
import queryCache from "../utils/cache";
import { joinableFiltersToParams, routeFiltersToParams } from "../utils/pathwayFilters";

const api = apiClient;

// Route costs grow with account age, so personalised results go stale sooner
// than the dataset itself, which only changes with a new build.
const DATASET_TTL = 300_000;
const PROGRESS_TTL = 60_000;

export function pathwayTrackersKey(): string {
    return "pathways:trackers";
}

export function routesToKey(to: string, filters: RouteFilters): string {
    return `pathways:routes:${to}:${routeFiltersToParams(filters).toString()}`;
}

export function joinableKey(filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">): string {
    return `pathways:joinable:${joinableFiltersToParams(filters).toString()}`;
}

export async function getPathwayTrackers(forceRefresh = false): Promise<PathwayTracker[]> {
    const cacheKey = pathwayTrackersKey();
    if (!forceRefresh) {
        const cached = queryCache.get<PathwayTracker[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<PathwayTracker[]>("/pathways/trackers");
        const trackers = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, trackers, DATASET_TTL);
        return trackers;
    } catch (error) {
        console.error("Failed to fetch pathway trackers", error);
        throw error;
    }
}

// Returns null for a tracker that isn't in the dataset. Not cached here: a
// cached null reads as a miss, so useQuery caches the wrapped result instead.
export async function getPathwayTracker(name: string): Promise<PathwayTrackerDetail | null> {
    try {
        const { data } = await api.get<PathwayTrackerDetail>(`/pathways/trackers/${encodeURIComponent(name)}`);
        return {
            ...data,
            invite_groups: data.invite_groups ?? [],
            routes_out: data.routes_out ?? [],
            routes_in: data.routes_in ?? [],
        };
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) return null;
        console.error(`Failed to fetch pathway tracker ${name}`, err);
        throw err;
    }
}

// The best route to `to` from each tracker the user is in.
export async function getRoutesTo(to: string, filters: RouteFilters, forceRefresh = false): Promise<FullRoute[]> {
    const cacheKey = routesToKey(to, filters);
    if (!forceRefresh) {
        const cached = queryCache.get<FullRoute[]>(cacheKey);
        if (cached) return cached;
    }
    const params = routeFiltersToParams(filters);
    params.set("to", to);
    try {
        const { data } = await api.get<FullRoute[]>("/pathways/routes", { params });
        const routes = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, routes, PROGRESS_TTL);
        return routes;
    } catch (error) {
        console.error(`Failed to fetch routes to ${to}`, error);
        throw error;
    }
}

// Invites the user can apply for now, from trackers they're in.
export async function getJoinable(
    filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">,
    forceRefresh = false
): Promise<Route[]> {
    const cacheKey = joinableKey(filters);
    if (!forceRefresh) {
        const cached = queryCache.get<Route[]>(cacheKey);
        if (cached) return cached;
    }
    try {
        const { data } = await api.get<Route[]>("/pathways/joinable", { params: joinableFiltersToParams(filters) });
        const routes = Array.isArray(data) ? data : [];
        queryCache.set(cacheKey, routes, PROGRESS_TTL);
        return routes;
    } catch (error) {
        console.error("Failed to fetch joinable routes", error);
        throw error;
    }
}

// Dataset freshness. Returns null if the backend doesn't expose it.
export async function getPathwaysStatus(): Promise<PathwaysStatus | null> {
    try {
        const { data } = await api.get<PathwaysStatus>("/pathways/status");
        return data;
    } catch (err: unknown) {
        if (isAxiosError(err) && err.response?.status === 404) return null;
        throw err;
    }
}
