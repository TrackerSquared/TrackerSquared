// Where view state is kept, applied the same way on every page:
//
//  - The URL holds what you're looking at: tab, search, filters, sort, range,
//    page. Defaults are left out so links stay short, and a value the page
//    can't read is dropped from the URL rather than kept beside a different
//    view. Sort and page size also remember the last one used, filled in when
//    the URL doesn't say.
//  - localStorage holds how you like to see it: columns, chart lines, zoom.
//
// This file is the plain logic, kept free of React so it can be tested. The
// hooks in useUrlState.ts and useStoredState.ts build on it.

// ---- URL params ----------------------------------------------------------

// How one URL param is read and written. parse returns undefined for a value
// the page can't use.
export interface ParamCodec<T> {
    parse(raw: string): T | undefined;
    format(value: T): string;
}

export const stringParam: ParamCodec<string> = {
    parse: (raw) => raw,
    format: (value) => value,
};

// Whole numbers, optionally no lower than min.
export function intParam(opts: { min?: number } = {}): ParamCodec<number> {
    return {
        parse: (raw) => {
            if (!/^-?\d+$/.test(raw)) return undefined;
            const n = Number(raw);
            if (!Number.isSafeInteger(n)) return undefined;
            if (opts.min !== undefined && n < opts.min) return undefined;
            return n;
        },
        format: (value) => String(value),
    };
}

export const boolParam: ParamCodec<boolean> = {
    parse: (raw) => (raw === "true" ? true : raw === "false" ? false : undefined),
    format: (value) => String(value),
};

// One of a fixed set of values, e.g. sort options or tab names.
export function oneOfParam<const T extends string>(values: readonly T[]): ParamCodec<T> {
    return {
        parse: (raw) => (values as readonly string[]).includes(raw) ? (raw as T) : undefined,
        format: (value) => value,
    };
}

// A comma-separated list. Any unreadable item makes the whole param invalid,
// so the URL never shows more than the page is using.
export function listParam<T>(item: ParamCodec<T>): ParamCodec<T[]> {
    return {
        parse: (raw) => {
            if (raw === "") return [];
            const out: T[] = [];
            for (const part of raw.split(",")) {
                const value = item.parse(part);
                if (value === undefined) return undefined;
                out.push(value);
            }
            return out;
        },
        format: (value) => value.map(item.format).join(","),
    };
}

// A local date and time as YYYY-MM-DDTHH:mm, the same form a
// datetime-local input uses.
export const dateTimeParam: ParamCodec<Date> = {
    parse: (raw) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(raw);
        if (!m) return undefined;
        const [y, mo, d, h, mi] = m.slice(1).map(Number);
        const date = new Date(y, mo - 1, d, h, mi);
        // Reject values JS would roll over, e.g. 2026-02-31 or 25:00.
        if (
            date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d ||
            date.getHours() !== h || date.getMinutes() !== mi
        ) return undefined;
        return date;
    },
    format: (value) => {
        const pad = (n: number) => String(n).padStart(2, "0");
        return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
    },
};

// A param that can be left unset, read as null. Use null as the default.
export function optionalParam<T>(codec: ParamCodec<T>): ParamCodec<T | null> {
    return {
        parse: (raw) => (raw === "" ? null : codec.parse(raw)),
        format: (value) => (value === null ? "" : codec.format(value)),
    };
}

// Sets a param in place, removing it when the value is the default.
export function writeParam<T>(
    params: URLSearchParams,
    name: string,
    codec: ParamCodec<T>,
    value: T,
    defaultValue: T
): void {
    const formatted = codec.format(value);
    if (formatted === codec.format(defaultValue)) params.delete(name);
    else params.set(name, formatted);
}

// What a param shows, and how the URL should change so it matches. raw is
// the param as it is in the URL, or null if it isn't there. The value comes
// from the URL if it's readable, else the last one remembered, else the
// default. A remembered value that isn't the default is put into the URL so
// a copied link shows the same thing; an unreadable one is removed.
export function resolveParam<T>(
    raw: string | null,
    codec: ParamCodec<T>,
    defaultValue: T,
    remembered?: T
): { value: T; fix: "none" | "remove" | "fill" } {
    const parsed = raw === null ? undefined : codec.parse(raw);
    if (parsed !== undefined) return { value: parsed, fix: "none" };
    if (remembered !== undefined && codec.format(remembered) !== codec.format(defaultValue)) {
        return { value: remembered, fix: "fill" };
    }
    return { value: defaultValue, fix: raw === null ? "none" : "remove" };
}

// Saves a param value as the one to remember, in the form
// parseRememberedParam reads. useUrlState does this itself; this is for pages
// that write the param some other way.
export function rememberParam<T>(key: string, codec: ParamCodec<T>, value: T): void {
    writeStored(key, codec.format(value));
}

// Remembered param values are stored as the param's own string form, so they
// go through the same codec as the URL.
export function parseRememberedParam<T>(raw: string | null, codec: ParamCodec<T>): T | undefined {
    return parseStored(raw, (value) => (typeof value === "string" ? codec.parse(value) : undefined));
}

// ---- localStorage --------------------------------------------------------

// Every key the app stores is "tracker_squared:<area>:<name>", e.g.
// "tracker_squared:trackers:sort".
export function storageKey(area: string, name: string): string {
    return `tracker_squared:${area}:${name}`;
}

function storage(): Storage | null {
    try {
        return typeof localStorage === "undefined" ? null : localStorage;
    } catch {
        // Some browsers throw on access when site data is blocked.
        return null;
    }
}

// The raw stored string, or null if there's none or storage is unavailable.
export function readStoredRaw(key: string): string | null {
    try {
        return storage()?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

// A stored JSON value, or undefined if missing, malformed or rejected by
// parse. parse checks the shape so old or hand-edited values can't break a
// page.
export function readStored<T>(key: string, parse: (value: unknown) => T | undefined): T | undefined {
    return parseStored(readStoredRaw(key), parse);
}

export function parseStored<T>(raw: string | null, parse: (value: unknown) => T | undefined): T | undefined {
    if (raw === null) return undefined;
    try {
        return parse(JSON.parse(raw));
    } catch {
        return undefined;
    }
}

// A stored set of on/off flags, such as which chart lines are shown. Takes
// each flag the defaults name from the stored value when it's a boolean, and
// the default otherwise, so adding or removing a flag never breaks old
// values.
export function parseFlags<T extends Record<string, boolean>>(value: unknown, defaults: T): T {
    const stored = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    const out: Record<string, boolean> = { ...defaults };
    for (const key of Object.keys(defaults)) {
        if (typeof stored[key] === "boolean") out[key] = stored[key];
    }
    return out as T;
}

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

function notify(key: string) {
    listeners.get(key)?.forEach((fn) => fn());
}

// Saves a value as JSON and tells anything watching that key. Failures (full
// or blocked storage) are logged and otherwise ignored: these are only view
// preferences.
export function writeStored(key: string, value: unknown): void {
    try {
        storage()?.setItem(key, JSON.stringify(value));
    } catch (err) {
        console.error(`Failed to save ${key}`, err);
    }
    notify(key);
}

export function removeStored(key: string): void {
    try {
        storage()?.removeItem(key);
    } catch (err) {
        console.error(`Failed to remove ${key}`, err);
    }
    notify(key);
}

// Calls onChange when the key is written here or in another tab.
export function subscribeStored(key: string, onChange: Listener): () => void {
    let set = listeners.get(key);
    if (!set) {
        set = new Set();
        listeners.set(key, set);
    }
    set.add(onChange);

    const onStorage = (e: StorageEvent) => {
        if (e.key === key || e.key === null) onChange();
    };
    const canListen = typeof window !== "undefined";
    if (canListen) window.addEventListener("storage", onStorage);

    return () => {
        set.delete(onChange);
        if (set.size === 0) listeners.delete(key);
        if (canListen) window.removeEventListener("storage", onStorage);
    };
}

// Moves values saved under old key names to new ones, so a rename doesn't
// lose anyone's preferences. A value already at the new key wins. The old key
// is removed either way. Safe to run on every load.
export function migrateStoredKeys(moves: readonly (readonly [from: string, to: string])[]): void {
    const s = storage();
    if (!s) return;
    for (const [from, to] of moves) {
        try {
            const old = s.getItem(from);
            if (old === null) continue;
            if (s.getItem(to) === null) s.setItem(to, old);
            s.removeItem(from);
        } catch (err) {
            console.error(`Failed to move ${from} to ${to}`, err);
        }
    }
}
