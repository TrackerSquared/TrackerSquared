import { storageKey } from "./viewState.ts";

// Where each history entry was opened from, so a page's Back link can
// return there instead of to a fixed parent. Recorded automatically on
// every navigation (see NavigationTracker); link sites don't pass anything.

/** The page an entry was opened from. */
export interface Origin {
    pathname: string;
    search: string;
    /** react-router's history index of that entry, for popping back to it. */
    idx: number | null;
    /** What the page was called when it was left, e.g. a tracker's name. */
    label: string | null;
}

export type NavAction = "PUSH" | "REPLACE" | "POP";

export interface EntrySnapshot {
    pathname: string;
    search: string;
    idx: number | null;
}

export interface OriginInput {
    action: NavAction;
    /** The entry shown before this navigation, or null on first load. */
    prev: EntrySnapshot | null;
    /** The origin recorded for prev. */
    prevOrigin: Origin | null;
    /** The label prev's page had when it was left. */
    prevLabel: string | null;
    pathname: string;
    /** What's already recorded for this entry (after a reload or Back). */
    existing: Origin | null | undefined;
    /** Set by navbar links: a fresh start, with nothing to go back to. */
    navRoot: boolean;
}

/**
 * The origin for the entry just navigated to.
 *
 * - POP (Back, Forward, reload) keeps what was recorded for the entry.
 * - A navbar link starts afresh with no origin.
 * - Staying on the same page (a tab push, a filter replace) keeps the
 *   page's origin, so it never becomes its own.
 * - A push to another page comes from the previous page.
 * - A replace to another page (a redirect, a wizard finishing) stands in
 *   for the replaced entry, so it keeps that entry's origin.
 */
export function resolveOrigin(input: OriginInput): Origin | null {
    const { action, prev, prevOrigin, prevLabel, pathname, existing, navRoot } = input;
    if (action === "POP" || prev === null) return existing ?? null;
    if (navRoot) return null;
    if (prev.pathname === pathname) return prevOrigin;
    if (action === "REPLACE") return prevOrigin;
    return { pathname: prev.pathname, search: prev.search, idx: prev.idx, label: prevLabel };
}

/** Adds an entry, dropping the oldest once there are more than max. */
export function capOrigins(
    map: Record<string, Origin | null>,
    key: string,
    origin: Origin | null,
    max: number
): Record<string, Origin | null> {
    const next = { ...map };
    delete next[key];
    next[key] = origin;
    const keys = Object.keys(next);
    for (let i = 0; i < keys.length - max; i++) delete next[keys[i]];
    return next;
}

export function parseOrigins(value: unknown): Record<string, Origin | null> | undefined {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const out: Record<string, Origin | null> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
        if (raw === null) {
            out[key] = null;
            continue;
        }
        if (!raw || typeof raw !== "object") continue;
        const o = raw as Record<string, unknown>;
        if (typeof o.pathname !== "string" || typeof o.search !== "string") continue;
        out[key] = {
            pathname: o.pathname,
            search: o.search,
            idx: typeof o.idx === "number" ? o.idx : null,
            label: typeof o.label === "string" ? o.label : null,
        };
    }
    return out;
}

// ---- Store ---------------------------------------------------------------
// Kept in sessionStorage: it survives a reload of the tab, and a new tab
// (which has no history to go back through) starts empty.

const STORE_KEY = storageKey("navigation", "origins");
const MAX_ENTRIES = 100;

function session(): Storage | null {
    try {
        return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
        return null;
    }
}

function load(): Record<string, Origin | null> {
    try {
        const raw = session()?.getItem(STORE_KEY);
        return (raw && parseOrigins(JSON.parse(raw))) || {};
    } catch {
        return {};
    }
}

let origins: Record<string, Origin | null> | null = null;
const titles = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;

function notify() {
    version++;
    listeners.forEach((fn) => fn());
}

export function subscribeNavigation(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Changes whenever an origin or a page title changes. */
export function navigationVersion(): number {
    return version;
}

export function getOrigin(key: string): Origin | null | undefined {
    origins ??= load();
    return origins[key];
}

export function setOrigin(key: string, origin: Origin | null): void {
    origins = capOrigins(origins ?? load(), key, origin, MAX_ENTRIES);
    try {
        session()?.setItem(STORE_KEY, JSON.stringify(origins));
    } catch {
        // Blocked or full storage only loses Back targets after a reload.
    }
    notify();
}

/** The name a page gave itself with usePageTitle, by pathname. */
export function getPageTitle(pathname: string): string | undefined {
    return titles.get(pathname);
}

export function setPageTitle(pathname: string, title: string): void {
    if (titles.get(pathname) === title) return;
    titles.set(pathname, title);
    notify();
}

/**
 * Link state for navbar links: a fresh start, so the page shows no Back
 * link. Pass as `state={NAV_ROOT_STATE}`.
 */
export const NAV_ROOT_STATE = { navRoot: true } as const;
