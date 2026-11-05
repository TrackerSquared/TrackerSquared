import { useCallback, useMemo, useSyncExternalStore } from "react";
import { parseStored, readStoredRaw, subscribeStored, writeStored } from "../utils/viewState";

/**
 * A view preference kept in localStorage, such as which chart lines are
 * shown. Every component using the same key sees the same value, and changes
 * made in another tab show up here too.
 *
 * Make key with storageKey(). parse checks a stored value and returns
 * undefined to fall back to the default. Pass a module-level parse and
 * fallback (or memoise them), so the value only changes when the stored one
 * does.
 */
export function useStoredState<T>(
    key: string,
    fallback: T,
    parse: (value: unknown) => T | undefined
): [T, (update: T | ((prev: T) => T)) => void] {
    const subscribe = useCallback((onChange: () => void) => subscribeStored(key, onChange), [key]);
    const raw = useSyncExternalStore(subscribe, () => readStoredRaw(key), () => null);

    const value = useMemo(() => parseStored(raw, parse) ?? fallback, [raw, parse, fallback]);

    const setValue = useCallback(
        (update: T | ((prev: T) => T)) => {
            // Read storage rather than the rendered value, so several updates
            // in a row each build on the last.
            const prev = parseStored(readStoredRaw(key), parse) ?? fallback;
            const next = typeof update === "function" ? (update as (prev: T) => T)(prev) : update;
            writeStored(key, next);
        },
        [key, parse, fallback]
    );

    return [value, setValue];
}
