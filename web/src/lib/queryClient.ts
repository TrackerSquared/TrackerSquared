import { QueryClient } from "@tanstack/react-query";

export const DEFAULT_STALE_TIME = 180_000; // 3 minutes: how long data counts as fresh
export const DEFAULT_GC_TIME = 86_400_000; // 24 hours: how long unused data is kept for instant display

/**
 * The one query client for the app. Data is kept long after it goes stale, so
 * returning to a page paints the last known numbers and revalidates behind them.
 * Nothing refetches on window focus, so the app stays quiet.
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: DEFAULT_STALE_TIME,
            gcTime: DEFAULT_GC_TIME,
            retry: 1,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
        },
    },
});

/**
 * Query keys are ":"-separated strings, e.g. "tracker_stats:1:1w", stored as
 * arrays so TanStack's partial matching gives prefix-by-segment semantics:
 * ["tracker_stats", "1"] matches "tracker_stats:1:1w" but not "tracker_stats:10:1w".
 */
export function toQueryKey(key: string): string[] {
    return key.split(":");
}

/**
 * Mark queries stale and refetch the ones on screen. Data stays in the cache, so
 * a page that mounts later still paints instantly and refreshes behind it.
 *
 * A string matches the key itself and everything nested under it. A trailing
 * ":" is ignored. A RegExp is tested against the ":"-joined key. No pattern marks
 * everything stale.
 */
export function invalidate(pattern?: string | RegExp): Promise<void> {
    if (pattern === undefined) return queryClient.invalidateQueries();
    if (pattern instanceof RegExp) {
        return queryClient.invalidateQueries({
            predicate: (query) => pattern.test(query.queryKey.join(":")),
        });
    }
    const prefix = pattern.endsWith(":") ? pattern.slice(0, -1) : pattern;
    return queryClient.invalidateQueries({ queryKey: toQueryKey(prefix) });
}
