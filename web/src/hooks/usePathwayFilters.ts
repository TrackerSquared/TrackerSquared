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
import { readStoredRaw, storageKey, writeStored } from "../utils/viewState";

const STORAGE_KEY = storageKey("pathways", "filters");

// The last route filters used, or null if none were saved.
export function loadSavedFilters(): RouteFilters | null {
    return routeFiltersFromJSON(readStoredRaw(STORAGE_KEY));
}

function saveFilters(filters: RouteFilters) {
    writeStored(STORAGE_KEY, filters);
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
        setSearchParams((prev) => applyRouteFiltersToParams(prev, saved), { replace: true, preventScrollReset: true });
    }, [urlHasFilters, setSearchParams]);

    const setFilters = useCallback(
        (update: RouteFilters | ((prev: RouteFilters) => RouteFilters)) => {
            const next = typeof update === "function" ? update(filters) : update;
            saveFilters(next);
            setSearchParams((prev) => applyRouteFiltersToParams(prev, next), { replace: true, preventScrollReset: true });
        },
        [filters, setSearchParams]
    );

    const clearFilters = useCallback(() => setFilters(DEFAULT_ROUTE_FILTERS), [setFilters]);

    return { filters, setFilters, clearFilters };
}
