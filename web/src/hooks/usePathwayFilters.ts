import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { RouteFilters } from "../types/pathways";
import {
    DEFAULT_ROUTE_FILTERS,
    applyRouteFiltersToParams,
    hasFilterParams,
    routeFiltersFromJSON,
    routeFiltersFromParams,
} from "../utils/pathwayFilters";

const STORAGE_KEY = "pathways:filters";

// The last route filters used, or null if none were saved.
export function loadSavedFilters(): RouteFilters | null {
    try {
        if (typeof localStorage === "undefined") return null;
        return routeFiltersFromJSON(localStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
}

function saveFilters(filters: RouteFilters) {
    try {
        if (typeof localStorage !== "undefined") {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
        }
    } catch (err) {
        console.error("Failed to save pathway filters", err);
    }
}

/**
 * Route search preferences. The URL is the source of truth, so a link shows
 * the same results. A URL without any filters picks up the last ones used,
 * which are saved to localStorage whenever they change.
 */
export function usePathwayFilters() {
    const [searchParams, setSearchParams] = useSearchParams();
    const urlHasFilters = hasFilterParams(searchParams);

    const filters = useMemo<RouteFilters>(() => {
        if (urlHasFilters) return routeFiltersFromParams(searchParams);
        return loadSavedFilters() ?? DEFAULT_ROUTE_FILTERS;
    }, [searchParams, urlHasFilters]);

    // Put saved filters into the URL so it matches what's shown.
    useEffect(() => {
        if (urlHasFilters) return;
        const saved = loadSavedFilters();
        if (!saved) return;
        setSearchParams((prev) => applyRouteFiltersToParams(prev, saved), { replace: true });
    }, [urlHasFilters, setSearchParams]);

    const setFilters = useCallback(
        (update: RouteFilters | ((prev: RouteFilters) => RouteFilters)) => {
            const next = typeof update === "function" ? update(filters) : update;
            saveFilters(next);
            setSearchParams((prev) => applyRouteFiltersToParams(prev, next), { replace: true });
        },
        [filters, setSearchParams]
    );

    const clearFilters = useCallback(() => setFilters(DEFAULT_ROUTE_FILTERS), [setFilters]);

    return { filters, setFilters, clearFilters };
}
