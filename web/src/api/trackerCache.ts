import type { QueryClient } from "@tanstack/react-query";
import type { Source, Tracker, TrackerWithStats } from "../types/tracker";
import { queryKeys } from "./queryKeys";
import { findTrackerBySlug } from "../utils/trackers";

export interface CachedTracker {
    tracker: Tracker;
    // Known when the tracker came from a with-stats response.
    sources?: Source[];
}

/**
 * A tracker the cache already holds, found by slug: from the tracker list, any
 * trackers-with-stats range, or a tracker page opened before. Lets the tracker
 * page go straight to its own requests instead of fetching the list first.
 * Prefers a row that carries the tracker's sources.
 */
export function cachedTrackerBySlug(queryClient: QueryClient, slug: string): CachedTracker | undefined {
    const rows: CachedTracker[] = [];
    const add = (item: unknown) => {
        if (!item || typeof item !== "object") return;
        rows.push("tracker" in item ? (item as TrackerWithStats) : { tracker: item as Tracker });
    };
    for (const [, data] of queryClient.getQueriesData({ queryKey: queryKeys.trackers.all })) {
        if (Array.isArray(data)) data.forEach(add);
        else add(data);
    }
    for (const [key, data] of queryClient.getQueriesData({ queryKey: queryKeys.tracker.all })) {
        if (key[2] === "stats") add(data);
    }

    const matches = rows.filter((row) => findTrackerBySlug([row.tracker], slug));
    return matches.find((row) => row.sources) ?? matches[0];
}
