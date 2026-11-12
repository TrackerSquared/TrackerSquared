import { QueryClient } from "@tanstack/react-query";
import { retryUnlessUnauthorized } from "../api/client.ts";

export const DEFAULT_STALE_TIME = 180_000; // 3 minutes: how long data counts as fresh
export const DEFAULT_GC_TIME = 86_400_000; // 24 hours: how long unused data is kept for instant display

/**
 * The one query client for the app. Data is kept long after it goes stale, so
 * returning to a page paints the last known numbers and revalidates behind them.
 * Nothing refetches on window focus, so the app stays quiet. A 401 isn't
 * retried: the session has ended, and the sign-in screen takes over.
 */
export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: DEFAULT_STALE_TIME,
            gcTime: DEFAULT_GC_TIME,
            retry: retryUnlessUnauthorized,
            refetchOnWindowFocus: false,
            refetchOnReconnect: true,
        },
    },
});
