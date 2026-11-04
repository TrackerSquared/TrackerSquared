import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import queryCache, { DEFAULT_STALE_TIME } from "../utils/cache";

export interface QueryOptions<T> {
    staleTimeMs?: number;
    enabled?: boolean;
    keepPreviousData?: boolean;
    onSuccess?: (data: T) => void;
    onError?: (error: Error) => void;
}

export interface UseQueryResult<T> {
    data: T | undefined;
    isLoading: boolean;
    isUpdating: boolean;
    isPlaceholderData: boolean;
    error: Error | null;
    refetch: (forceRefresh?: boolean) => Promise<T | undefined>;
    setData: (data: T | ((prev: T | undefined) => T)) => void;
}

/**
 * useQuery Hook
 *
 * Backed by useSyncExternalStore and InMemoryCache.
 * Supports synchronous cache hydration, stale-while-revalidate,
 * request deduplication, and reactive cache invalidation notifications.
 */
export function useQuery<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: QueryOptions<T> = {}
): UseQueryResult<T> {
    const { staleTimeMs = DEFAULT_STALE_TIME, enabled = true, keepPreviousData = false } = options;

    const rawData = useSyncExternalStore(
        useCallback((onStoreChange) => {
            if (!enabled) return () => {};
            return queryCache.subscribe(key, onStoreChange);
        }, [key, enabled]),
        useCallback(() => {
            return queryCache.get<T>(key, true) ?? undefined;
        }, [key])
    );

    // The last data shown, and the key it belongs to.
    const [last, setLast] = useState<{ key: string; data: T } | undefined>(undefined);
    if (rawData !== undefined && (rawData !== last?.data || key !== last.key)) {
        setLast({ key, data: rawData });
    }

    // After an invalidation the entry is gone until the refetch lands. Keep
    // showing what this key had, rather than flashing back to empty.
    const isRevalidating = rawData === undefined && last !== undefined && last.key === key;
    const isPlaceholderData = Boolean(
        keepPreviousData && rawData === undefined && last !== undefined && last.key !== key
    );
    const data = rawData ?? (isRevalidating || isPlaceholderData ? last?.data : undefined);

    const [prevKey, setPrevKey] = useState(key);
    const [isFetching, setIsFetching] = useState(() => Boolean(enabled && !queryCache.has(key, false)));
    const [error, setError] = useState<Error | null>(null);

    if (key !== prevKey) {
        setPrevKey(key);
        setIsFetching(Boolean(enabled && !queryCache.has(key, false)));
        // An error belongs to the key that failed.
        setError(null);
    }

    // Refetch whenever the entry goes missing, whether on first mount, a key
    // change, or someone invalidating it while this component is showing it.
    const isMissing = rawData === undefined;
    const [prevMissing, setPrevMissing] = useState(isMissing);
    if (isMissing !== prevMissing) {
        setPrevMissing(isMissing);
        if (isMissing && enabled) setIsFetching(true);
    }

    const fetcherRef = useRef(fetcher);
    const optionsRef = useRef(options);
    const keyRef = useRef(key);
    useEffect(() => {
        fetcherRef.current = fetcher;
        optionsRef.current = options;
        keyRef.current = key;
    });

    const refetch = useCallback(
        async (forceRefresh = false): Promise<T | undefined> => {
            if (!enabled) return undefined;
            setIsFetching(true);
            try {
                const fresh = await queryCache.fetchWithCache(key, fetcherRef.current, {
                    forceRefresh,
                    staleTimeMs,
                });
                setError(null);
                optionsRef.current.onSuccess?.(fresh);
                return fresh;
            } catch (err: unknown) {
                const normalized = err instanceof Error ? err : new Error(String(err));
                setError(normalized);
                optionsRef.current.onError?.(normalized);
                return undefined;
            } finally {
                setIsFetching(false);
            }
        },
        [key, enabled, staleTimeMs]
    );

    useEffect(() => {
        if (!enabled) return;

        // Only a key change makes this result stale. The data landing flips
        // isMissing and re-runs this effect, so a cleanup flag would drop the
        // very result it was waiting for and leave isFetching stuck on.
        if (!queryCache.has(key, false)) {
            queryCache
                .fetchWithCache(key, fetcherRef.current, { forceRefresh: false, staleTimeMs })
                .then((fresh) => {
                    if (keyRef.current === key) {
                        setError(null);
                        optionsRef.current.onSuccess?.(fresh);
                    }
                })
                .catch((err) => {
                    if (keyRef.current === key) {
                        const normalized = err instanceof Error ? err : new Error(String(err));
                        setError(normalized);
                        optionsRef.current.onError?.(normalized);
                    }
                })
                .finally(() => {
                    if (keyRef.current === key) {
                        setIsFetching(false);
                    }
                });
        }
    }, [key, enabled, staleTimeMs, isMissing]);

    const setData = useCallback(
        (dataOrUpdater: T | ((prev: T | undefined) => T)) => {
            // Falls back to what's on screen, so an update made straight after an
            // invalidation edits the shown list instead of starting from nothing.
            const current = queryCache.get<T>(key, true) ?? data;
            const next = typeof dataOrUpdater === "function"
                ? (dataOrUpdater as (prev: T | undefined) => T)(current)
                : dataOrUpdater;
            queryCache.set(key, next, staleTimeMs);
        },
        [key, staleTimeMs, data]
    );

    const hasData = data !== undefined;
    const isLoading = !hasData && isFetching;
    const isUpdating = hasData && isFetching;

    return {
        data,
        isLoading,
        isUpdating,
        isPlaceholderData,
        error,
        refetch,
        setData,
    };
}

export default useQuery;
