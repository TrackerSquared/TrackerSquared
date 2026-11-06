import { useCallback, useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDefinitions } from "./useDefinitions";
import { queries } from "../api/queries";
import type { PathwayTracker, RouteFilters } from "../types/pathways";
import { closedRoutesLast, groupJoinable, indexByLowerName } from "../utils/pathwayDirectory";

// Every tracker in the dataset (the backend sorts them by name), plus lookups by the dataset's
// own name (`byName`) and by any capitalisation of it (`findByName`, for
// definition names).
export function usePathwayTrackers() {
    const query = useQuery(queries.pathways.trackers());
    const trackers = useMemo(() => query.data ?? [], [query.data]);
    const byName = useMemo(() => new Map(trackers.map((t) => [t.name, t])), [trackers]);
    const byLowerName = useMemo(() => indexByLowerName(trackers), [trackers]);
    const findByName = useCallback(
        (name: string | undefined): PathwayTracker | undefined => (name ? byLowerName.get(name.toLowerCase()) : undefined),
        [byLowerName]
    );
    return { ...query, trackers, byName, findByName };
}

// One tracker's details. `notFound` is set when it isn't in the dataset.
export function usePathwayTracker(name: string | undefined) {
    const query = useQuery({ ...queries.pathways.tracker(name ?? ""), enabled: Boolean(name) });
    return {
        ...query,
        detail: query.data ?? null,
        notFound: query.data === null,
    };
}

// The best route to `to` from each tracker the user is in, in the backend's
// order, with routes through a closed thread moved last.
export function useRoutesTo(to: string | null, filters: RouteFilters) {
    const query = useQuery({
        ...queries.pathways.routes(to ?? "", filters),
        enabled: Boolean(to),
        placeholderData: keepPreviousData,
    });
    const routes = useMemo(() => closedRoutesLast(query.data ?? []), [query.data]);
    return { ...query, routes };
}

export function useJoinable(filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">, enabled = true) {
    const query = useQuery({ ...queries.pathways.joinable(filters), enabled, placeholderData: keepPreviousData });
    return { ...query, routes: query.data ?? [] };
}

// Trackers you could apply to now, not counting ones you're already in,
// grouped by destination: `ready` meets everything, `manual` has only manual
// checks left.
export function useJoinableNow(filters: Pick<RouteFilters, "activeOnly" | "inviteForumsOnly">, enabled = true) {
    const joinable = useJoinable(filters, enabled);
    const { byName } = usePathwayTrackers();
    const groups = useMemo(
        () => groupJoinable(joinable.routes, { byName, showMembers: false, type: "all" }),
        [joinable.routes, byName]
    );
    return { ...joinable, ...groups };
}

export function usePathwaysStatus() {
    const query = useQuery(queries.pathways.status());
    return query.data ?? null;
}

// Links pathways tracker names to the app: the user's own tracker (its slug,
// for /trackers/:slug) and the definition slug (for its icon). Definition names
// are matched to dataset names ignoring case, as the backend does, and the maps
// are keyed by the dataset's spelling so callers can look up `route.from` etc.
export function usePathwayLinks() {
    const { data: trackers } = useQuery(queries.trackers.list());
    const { definitions } = useDefinitions();
    const { findByName } = usePathwayTrackers();
    return useMemo(() => {
        // Not in the dataset: nothing will look it up, so it can be skipped.
        const datasetName = (name: string | undefined) => findByName(name)?.name;
        const trackerSlugs = new Map<string, string>();
        const trackerIds = new Map<string, number>();
        for (const t of trackers ?? []) {
            const name = datasetName(t.definition?.name);
            if (name && !trackerSlugs.has(name)) {
                trackerSlugs.set(name, t.slug);
                trackerIds.set(name, t.id);
            }
        }
        const definitionSlugs = new Map<string, string>();
        for (const d of definitions) {
            const name = datasetName(d.name);
            if (name && !definitionSlugs.has(name)) definitionSlugs.set(name, d.slug);
        }
        return { trackerSlugs, trackerIds, definitionSlugs };
    }, [trackers, definitions, findByName]);
}

export type PathwayLinks = ReturnType<typeof usePathwayLinks>;
