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
export type TrackerSlugs = Iterable<string> | "all";

function key(queryKey: QueryKey): Promise<void> {
    return queryClient.invalidateQueries({ queryKey });
}

// Per-tracker queries of the given kinds, for the given trackers.
function trackerQueries(kinds: readonly TrackerQueryKind[], trackerSlugs: TrackerSlugs): Promise<void> {
    const ids = trackerSlugs === "all" ? null : new Set(trackerSlugs);
    return queryClient.invalidateQueries({
        predicate: ({ queryKey: [root, slug, kind] }) =>
            root === "tracker" &&
            kinds.includes(kind as TrackerQueryKind) &&
            (ids === null || ids.has(slug as string)),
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

/** A tracker was imported from Prowlarr: it was added and its indexers linked. */
export function trackerImported(): Promise<void> {
    return all(trackerAdded(), prowlarrIndexersChanged());
}

/** A tracker's own settings changed: everything about it, and fleet views that show it. */
export function trackerChanged(slug: string): Promise<void> {
    return all(
        key(queryKeys.trackers.all),
        key(queryKeys.tracker.one(slug)),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
        key(queryKeys.analytics.all),
    );
}

/**
 * A tracker was deleted: forget what was cached for it and refresh the fleet.
 * The server deletes its userscript keys with it, so the key list moves too.
 */
export function trackerDeleted(slug: string): Promise<void> {
    queryClient.removeQueries({ queryKey: queryKeys.tracker.one(slug) });
    return all(
        key(queryKeys.trackers.all),
        apiKeysChanged(),
        key(queryKeys.datapoints.all),
        key(queryKeys.analytics.all),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
        key(queryKeys.trackerEvents.all),
    );
}

/** Data points were added, edited or removed, and everything computed from them moved. */
export function dataPointsChanged(trackerSlugs: TrackerSlugs): Promise<void> {
    return all(
        trackerQueries(DATA_KINDS, trackerSlugs),
        key(queryKeys.trackers.withStatsAll),
        key(queryKeys.datapoints.all),
        key(queryKeys.analytics.all),
        key(queryKeys.targets.all),
        key(queryKeys.groupEvents.all),
    );
}

/** A tracker's sources were enabled, disabled or rescheduled. */
export function sourcesChanged(trackerSlugs: TrackerSlugs): Promise<void> {
    return all(trackerQueries(["sources", "stats"], trackerSlugs), key(queryKeys.trackers.all));
}

/** Sources were synced: new data points, and new last-sync times. */
export function sourcesSynced(trackerSlugs: TrackerSlugs): Promise<void> {
    return all(sourcesChanged(trackerSlugs), dataPointsChanged(trackerSlugs));
}

/**
 * The server says these trackers' data points changed: a userscript in
 * another tab, a scheduled sync, another device. The same as a sync, since
 * a stored point also moves the per-source last-sync times.
 */
export function dataArrived(trackerSlugs: TrackerSlugs): Promise<void> {
    return sourcesSynced(trackerSlugs);
}

/** A tracker action ran on the server, which can change the tracker and its data. */
export function trackerActionRan(slug: string): Promise<void> {
    return all(trackerChanged(slug), dataPointsChanged([slug]));
}

export function credentialsChanged(slug: string): Promise<void> {
    return key(queryKeys.tracker.credentials(slug));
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

export function targetsChanged(trackerSlugs: TrackerSlugs): Promise<void> {
    return all(key(queryKeys.targets.all), trackerQueries(["targets"], trackerSlugs));
}

export function groupEventsChanged(): Promise<void> {
    return all(key(queryKeys.groupEvents.all), trackerQueries(["group_events"], "all"));
}

/** A tracker's freeleech events were created, edited or deleted: its own list and every tracker's. */
export function trackerEventsChanged(slug: string): Promise<void> {
    return all(key(queryKeys.tracker.trackerEvents(slug)), key(queryKeys.trackerEvents.all));
}

/** Indexer links, or an indexer's state in Prowlarr, changed. */
export function prowlarrIndexersChanged(): Promise<void> {
    return all(
        key(queryKeys.prowlarr.allIndexers()),
        key(queryKeys.prowlarr.importCandidates()),
        trackerQueries(["prowlarr_indexers"], "all"),
    );
}

/** The Prowlarr connection changed, so everything read through it may have too. */
export function prowlarrSettingsChanged(): Promise<void> {
    return all(key(queryKeys.prowlarr.all), trackerQueries(["prowlarr_indexers"], "all"));
}

/** The qui connection changed, so everything read through it may have too. */
export function quiSettingsChanged(): Promise<void> {
    return all(key(queryKeys.qui.all), trackerQueries(["qui"], "all"));
}

/** Update checks were turned on or off: the version and changelog come from them. */
export function updateCheckChanged(): Promise<void> {
    return all(key(queryKeys.settings.general()), key(queryKeys.system.version()), key(queryKeys.system.changelog()));
}

/** A key was created or revoked, including one made by a userscript install. */
export function apiKeysChanged(): Promise<void> {
    return key(queryKeys.auth.keys());
}

export function trackerQuiChanged(slug: string): Promise<void> {
    return key(queryKeys.tracker.qui(slug));
}
