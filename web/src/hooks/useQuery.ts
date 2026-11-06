import { useCallback, useEffect, useMemo, useRef } from "react";
import { keepPreviousData as keepPreviousDataFn, useQuery as useTanStackQuery, useQueryClient } from "@tanstack/react-query";
import { toQueryKey } from "../lib/queryClient";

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
 * Thin adapter over TanStack Query that keeps the app's original useQuery
 * signature. Cached data is shown immediately and revalidated in the
 * background; isLoading is true only when there is nothing to show.
 */
export function useQuery<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: QueryOptions<T> = {}
): UseQueryResult<T> {
    const { staleTimeMs, enabled = true, keepPreviousData = false } = options;
    const queryClient = useQueryClient();
    const queryKey = useMemo(() => toQueryKey(key), [key]);

    // Callbacks fire on real fetches only, never when data is served from cache.
    const callbacks = useRef({ fetcher, onSuccess: options.onSuccess, onError: options.onError });
    useEffect(() => {
        callbacks.current = { fetcher, onSuccess: options.onSuccess, onError: options.onError };
    });

    const queryFn = useCallback(async (): Promise<T> => {
        try {
            const fresh = await callbacks.current.fetcher();
            callbacks.current.onSuccess?.(fresh);
            return fresh;
        } catch (err: unknown) {
            const normalized = err instanceof Error ? err : new Error(String(err));
            callbacks.current.onError?.(normalized);
            throw normalized;
        }
    }, []);

    const query = useTanStackQuery<T, Error>({
        queryKey,
        queryFn,
        staleTime: staleTimeMs,
        enabled,
        placeholderData: keepPreviousData ? keepPreviousDataFn : undefined,
    });

    const { data, refetch: refetchQuery } = query;

    const refetch = useCallback(
        async (forceRefresh = false): Promise<T | undefined> => {
            if (!enabled) return undefined;
            try {
                if (forceRefresh) {
                    const result = await refetchQuery();
                    return result.isError ? undefined : result.data;
                }
                return await queryClient.fetchQuery({ queryKey, queryFn, staleTime: staleTimeMs });
            } catch {
                return undefined;
            }
        },
        [enabled, queryClient, queryKey, queryFn, staleTimeMs, refetchQuery]
    );

    const setData = useCallback(
        (dataOrUpdater: T | ((prev: T | undefined) => T)) => {
            // Falls back to what's on screen, so an update made while showing
            // placeholder data edits the visible list instead of starting from nothing.
            const current = queryClient.getQueryData<T>(queryKey) ?? data;
            const next = typeof dataOrUpdater === "function"
                ? (dataOrUpdater as (prev: T | undefined) => T)(current)
                : dataOrUpdater;
            queryClient.setQueryData<T>(queryKey, next);
        },
        [queryClient, queryKey, data]
    );

    const hasData = data !== undefined;

    return {
        data,
        isLoading: !hasData && query.isFetching,
        isUpdating: hasData && query.isFetching,
        isPlaceholderData: query.isPlaceholderData,
        error: query.error ?? null,
        refetch,
        setData,
    };
}

export default useQuery;
