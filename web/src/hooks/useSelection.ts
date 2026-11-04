import { useCallback, useEffect, useRef, useState } from "react";

// A set of selected items for a table with checkboxes, keyed by `getKey`.
// Whole items are kept, not just keys, so a page can describe what an action
// will do to the selection even after the rows have scrolled or paged away.
//
// `toggle` with `range` (the rows currently shown, in order) selects or
// clears everything between the last-toggled row and this one, like
// shift-clicking in a file manager.
export function useSelection<T>(getKey: (item: T) => string) {
    const [selected, setSelected] = useState<ReadonlyMap<string, T>>(() => new Map());
    const anchorRef = useRef<string | null>(null);
    const getKeyRef = useRef(getKey);
    useEffect(() => {
        getKeyRef.current = getKey;
    });

    const toggle = useCallback((item: T, range?: readonly T[]) => {
        const key = getKeyRef.current(item);
        const anchor = anchorRef.current;
        anchorRef.current = key;
        setSelected((prev) => {
            const next = new Map(prev);
            const on = !prev.has(key);
            let items = [item];
            if (range && anchor !== null) {
                const keys = range.map((r) => getKeyRef.current(r));
                const from = keys.indexOf(anchor);
                const to = keys.indexOf(key);
                if (from !== -1 && to !== -1) {
                    items = range.slice(Math.min(from, to), Math.max(from, to) + 1);
                }
            }
            for (const it of items) {
                if (on) next.set(getKeyRef.current(it), it);
                else next.delete(getKeyRef.current(it));
            }
            return next;
        });
    }, []);

    // Selects or clears all of `items`, e.g. from a header checkbox.
    const setMany = useCallback((items: readonly T[], on: boolean) => {
        setSelected((prev) => {
            const next = new Map(prev);
            for (const it of items) {
                if (on) next.set(getKeyRef.current(it), it);
                else next.delete(getKeyRef.current(it));
            }
            return next;
        });
    }, []);

    // Swaps items after an action: removes `removeKeys`, then adds or
    // refreshes `upsert`. Handles items whose key changed.
    const update = useCallback((removeKeys: Iterable<string>, upsert: readonly T[] = []) => {
        setSelected((prev) => {
            const next = new Map(prev);
            for (const key of removeKeys) next.delete(key);
            for (const it of upsert) next.set(getKeyRef.current(it), it);
            return next;
        });
    }, []);

    const clear = useCallback(() => {
        anchorRef.current = null;
        setSelected(new Map());
    }, []);

    return { selected, count: selected.size, toggle, setMany, update, clear };
}
