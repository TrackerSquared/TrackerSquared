import type { QueryKey } from "@tanstack/react-query";
import { queryClient } from "../lib/queryClient.ts";
import { queryKeys, type TrackerQueryKind } from "./queryKeys.ts";

/**
 * What to refresh after something changes, named for what happened.
 *
 * Invalidating marks queries stale: the ones on screen refetch in the
 * background and keep showing their data meanwhile, and the rest refetch the
 * next time they're shown. Every function resolves once the on-screen
 * refetches have landed, so a caller can await it or not.
 *
 * Call these only after the server has accepted the change.
 */

/** Which trackers a change touched: some, or every one of them. */
export type TrackerIds = Iterable<number> | "all";

function key(queryKey: QueryKey): Promise<void> {
    return queryClient.invalidateQueries({ queryKey });
}

// Per-tracker queries of the given kinds, for the given trackers.
function trackerQueries(kinds: readonly TrackerQueryKind[], trackerIds: TrackerIds): Promise<void> {
    const ids = trackerIds === "all" ? null : new Set(trackerIds);
    return queryClient.invalidateQueries({
        predicate: ({ queryKey: [root, id, kind] }) =>
            root === "tracker" &&
            kinds.includes(kind as TrackerQueryKind) &&
            (ids === null || ids.has(id as number)),
    });
}

async function all(...work: Promise<void>[]): Promise<void> {
    await Promise.all(work);
}

// Everything computed from data points, per tracker.
const DATA_KINDS = ["stats", "data", "progression", "group_events", "targets"] as const;

/** A Refresh button: everything may be out of date. */
export function refreshAll(): Promise<void> {
    return queryClient.invalidateQueries();
}

/** A tracker was added. */
export function trackerAdded(): Promise<void> {
    return key(queryKeys.trackers.all);
}

/** A tracker's own settings changed: everything about it, and fleet views that show it. */
export function trackerChanged(id: number): Promise<void> {
    return all(
        key(queryKeys.trackers.all),
        key(queryKeys.tracker.one(id)),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
        key(queryKeys.analytics.all),
    );
}

/**
 * A tracker was deleted: forget what was cached for it and refresh the fleet.
 * The server deletes its userscript keys with it, so the key list moves too.
 */
export function trackerDeleted(id: number): Promise<void> {
    queryClient.removeQueries({ queryKey: queryKeys.tracker.one(id) });
    return all(
        key(queryKeys.trackers.all),
        apiKeysChanged(),
        key(queryKeys.datapoints.all),
        key(queryKeys.analytics.all),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
    );
}

/** Data points were added, edited or removed, and everything computed from them moved. */
export function dataPointsChanged(trackerIds: TrackerIds): Promise<void> {
    return all(
        trackerQueries(DATA_KINDS, trackerIds),
        key(queryKeys.trackers.withStatsAll),
        key(queryKeys.datapoints.all),
        key(queryKeys.analytics.all),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
    );
}

/** A tracker's sources were enabled, disabled or rescheduled. */
export function sourcesChanged(trackerIds: TrackerIds): Promise<void> {
    return all(trackerQueries(["sources", "stats"], trackerIds), key(queryKeys.trackers.all));
}

/** Sources were synced: new data points, and new last-sync times. */
export function sourcesSynced(trackerIds: TrackerIds): Promise<void> {
    return all(sourcesChanged(trackerIds), dataPointsChanged(trackerIds));
}

/** A tracker action ran on the server, which can change the tracker and its data. */
export function trackerActionRan(id: number): Promise<void> {
    return all(trackerChanged(id), dataPointsChanged([id]));
}

export function credentialsChanged(id: number): Promise<void> {
    return key(queryKeys.tracker.credentials(id));
}

/** Automations, or which trackers they're linked to, changed. */
export function automationsChanged(): Promise<void> {
    return all(key(queryKeys.automations.all), trackerQueries(["automations"], "all"));
}

/** Trackers carry their definition, so they refresh too. */
export function definitionsChanged(): Promise<void> {
    return all(key(queryKeys.definitions.all), key(queryKeys.trackers.all));
}

export function webhooksChanged(): Promise<void> {
    return key(queryKeys.webhooks.all);
}

export function targetsChanged(trackerIds: TrackerIds): Promise<void> {
    return all(key(queryKeys.targets.all), trackerQueries(["targets"], trackerIds));
}

export function groupEventsChanged(): Promise<void> {
    return all(key(queryKeys.groupEvents.all), trackerQueries(["group_events"], "all"));
}

/** Indexer links, or an indexer's state in Prowlarr, changed. */
export function prowlarrIndexersChanged(): Promise<void> {
    return all(key(queryKeys.prowlarr.allIndexers()), trackerQueries(["prowlarr_indexers"], "all"));
}

/** The Prowlarr connection changed, so everything read through it may have too. */
export function prowlarrSettingsChanged(): Promise<void> {
    return all(key(queryKeys.prowlarr.all), trackerQueries(["prowlarr_indexers"], "all"));
}

/** The qui connection changed, so everything read through it may have too. */
export function quiSettingsChanged(): Promise<void> {
    return all(key(queryKeys.qui.all), trackerQueries(["qui"], "all"));
}

/** A key was created or revoked, including one made by a userscript install. */
export function apiKeysChanged(): Promise<void> {
    return key(queryKeys.auth.keys());
}

export function trackerQuiChanged(id: number): Promise<void> {
    return key(queryKeys.tracker.qui(id));
}
