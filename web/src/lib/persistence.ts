import { defaultShouldDehydrateQuery, type QueryClient } from "@tanstack/react-query";
import { persistQueryClient, removeOldestQuery, type PersistedClient } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { DEFAULT_GC_TIME } from "./queryClient";
import { deserializeCache, serializeCache, shouldPersist } from "./cacheStorage";
import { storageKey } from "../utils/viewState";

// Some browsers throw on access when site data is blocked; then nothing is saved.
function localStorageOrNull(): Storage | null {
    try {
        return typeof localStorage === "undefined" ? null : localStorage;
    } catch {
        return null;
    }
}

/**
 * Restores the saved cache into `queryClient`, then keeps saving it as it
 * changes. Resolves once the restore is done (or has failed and been
 * discarded), so the app can render with the data already in place.
 *
 * Everything restored counts as stale, so each page shows it and then
 * revalidates once. A save can't say whether a query was invalidated before
 * the reload, so trusting its age could show outdated data as fresh.
 *
 * A save from another build is thrown away, since the shapes it holds may
 * have changed, and so is one older than a day, matching how long the client
 * keeps unused data. When the quota is full the oldest queries are dropped
 * until it fits.
 */
export function startCachePersistence(queryClient: QueryClient): Promise<void> {
    const persister = createAsyncStoragePersister({
        storage: localStorageOrNull(),
        key: storageKey("query", "cache"),
        serialize: serializeCache,
        deserialize: (text) => deserializeCache<PersistedClient>(text),
        retry: removeOldestQuery,
    });

    const [, restored] = persistQueryClient({
        queryClient,
        persister,
        maxAge: DEFAULT_GC_TIME,
        buster: __BUILD_ID__,
        dehydrateOptions: {
            shouldDehydrateQuery: (query) => defaultShouldDehydrateQuery(query) && shouldPersist(query.queryKey),
        },
    });
    return restored.then(() => queryClient.invalidateQueries({ refetchType: "none" }));
}
