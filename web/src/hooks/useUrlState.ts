import { useCallback, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    parseRememberedParam,
    readStoredRaw,
    resolveParam,
    rememberParam,
    writeParam,
    type ParamCodec,
} from "../utils/viewState";

export type HistoryMode = "replace" | "push";

export interface UrlStateOptions {
    /**
     * A storageKey() to remember the last value under. When the URL doesn't
     * set the param, the remembered value is used and put into the URL. Use
     * for sort and page size, not for search or filters.
     */
    remember?: string;
    /**
     * "push" adds a history entry so Back returns to the previous value. Use
     * for tabs. Defaults to "replace", for filters, sort, search and range.
     */
    history?: HistoryMode;
}

export interface UrlStateSetOptions {
    /** Other params to remove in the same change, e.g. a tab's own filters. */
    clear?: readonly string[];
    /** Overrides the hook's history mode for this change. */
    history?: HistoryMode;
}

export type UrlStateSetter<T> = (update: T | ((prev: T) => T), opts?: UrlStateSetOptions) => void;

/**
 * Changes the query string, starting from the current URL rather than the
 * one last rendered. Several params set in the same tick (one from each
 * hook) then all survive, which react-router's setSearchParams doesn't
 * guarantee.
 */
export function useUpdateSearch() {
    const navigate = useNavigate();
    return useCallback(
        (mutate: (params: URLSearchParams) => void, history: HistoryMode = "replace") => {
            const current = window.location.search;
            const params = new URLSearchParams(current);
            mutate(params);
            const search = params.toString() ? `?${params}` : "";
            if (search === current) return;
            navigate({ search, hash: window.location.hash }, { replace: history === "replace", preventScrollReset: true });
        },
        [navigate]
    );
}

/**
 * One URL param, read and written through a codec. The default is left out
 * of the URL, and a value the codec can't read is removed so the URL always
 * matches what's shown.
 *
 * Pass a module-level codec and a default that only changes when it means
 * something different (a primitive, a constant, or a memoised value).
 */
export function useUrlState<T>(
    name: string,
    codec: ParamCodec<T>,
    defaultValue: T,
    opts: UrlStateOptions = {}
): [T, UrlStateSetter<T>] {
    const { remember, history = "replace" } = opts;
    const { search } = useLocation();
    const updateSearch = useUpdateSearch();

    const raw = new URLSearchParams(search).get(name);
    const rememberedRaw = remember ? readStoredRaw(remember) : null;

    const { value, fix } = useMemo(
        () => resolveParam(raw, codec, defaultValue, parseRememberedParam(rememberedRaw, codec)),
        [raw, rememberedRaw, codec, defaultValue]
    );

    // Bring the URL in line: drop a value it can't use, or show the
    // remembered one. Replaced, so Back doesn't land on the unfixed URL.
    useEffect(() => {
        if (fix === "none") return;
        updateSearch((params) => {
            if (fix === "remove") params.delete(name);
            else writeParam(params, name, codec, value, defaultValue);
        });
    }, [fix, name, codec, value, defaultValue, updateSearch]);

    const setValue = useCallback<UrlStateSetter<T>>(
        (update, setOpts = {}) => {
            let next: T | undefined;
            updateSearch((params) => {
                const remembered = remember ? parseRememberedParam(readStoredRaw(remember), codec) : undefined;
                const prev = resolveParam(params.get(name), codec, defaultValue, remembered).value;
                next = typeof update === "function" ? (update as (prev: T) => T)(prev) : update;
                writeParam(params, name, codec, next, defaultValue);
                setOpts.clear?.forEach((key) => params.delete(key));
            }, setOpts.history ?? history);
            if (remember && next !== undefined) rememberParam(remember, codec, next);
        },
        [updateSearch, name, codec, defaultValue, remember, history]
    );

    return [value, setValue];
}
