import type { FullRoute, PathwaysStatus, PathwayTracker, PathwayTrackerDetail, Route, RouteFilters } from "../types/pathways";
import apiClient, { isAxiosError } from "./client";
import { joinableFiltersToParams, routeFiltersToParams } from "../utils/pathwayFilters";

const api = apiClient;

export function pathwayTrackersKey(): string {
    return "pathways:trackers";
}

export function routesToKey(to: string, filters: RouteFilters): string {
    return `pathways:routes:${to}:${routeFiltersToParams(filters).toString()}`;
}

export function joinableKey(filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">): string {
    return `pathways:joinable:${joinableFiltersToParams(filters).toString()}`;
}

export async function getPathwayTrackers(): Promise<PathwayTracker[]> {
    try {
        const { data } = await api.get<PathwayTracker[]>("/pathways/trackers");
        return Array.isArray(data) ? data : [];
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
export async function getRoutesTo(to: string, filters: RouteFilters): Promise<FullRoute[]> {
    const params = routeFiltersToParams(filters);
    params.set("to", to);
    try {
        const { data } = await api.get<FullRoute[]>("/pathways/routes", { params });
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error(`Failed to fetch routes to ${to}`, error);
        throw error;
    }
}

// Invites the user can apply for now, from trackers they're in.
export async function getJoinable(
    filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">
): Promise<Route[]> {
    try {
        const { data } = await api.get<Route[]>("/pathways/joinable", { params: joinableFiltersToParams(filters) });
        return Array.isArray(data) ? data : [];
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
