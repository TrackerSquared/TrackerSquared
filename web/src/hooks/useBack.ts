import { useEffect, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    getOrigin,
    getPageTitle,
    navigationVersion,
    setPageTitle,
    subscribeNavigation,
} from "../utils/navigationOrigins";
import { routeLabel, routeParent } from "../utils/routeMeta";

export interface BackTarget {
    /** The URL Back leads to, for the link's href. */
    to: string;
    /** The page's name, e.g. "Trackers" or a tracker's name. */
    label: string;
    /** Goes back: pops history to the origin when it can, else navigates. */
    go: () => void;
}

function useNavigationVersion() {
    return useSyncExternalStore(subscribeNavigation, navigationVersion);
}

function currentIdx(): number | null {
    const idx = window.history.state?.idx;
    return typeof idx === "number" ? idx : null;
}

/**
 * Where this page's Back leads: the page it was opened from, or else
 * `fallback`, or else the route's parent. Null when there's none of those,
 * which is how top-level pages show Back only after an in-app link.
 */
export function useBack(fallback?: string): BackTarget | null {
    useNavigationVersion();
    const location = useLocation();
    const navigate = useNavigate();
    const origin = getOrigin(location.key);

    const to = origin ? `${origin.pathname}${origin.search}` : (fallback ?? routeParent(location.pathname));
    if (to === null) return null;
    const originIdx = origin?.idx ?? null;

    const go = () => {
        const idx = currentIdx();
        // Pop back to the origin entry, so its tab, filters and scroll come
        // back too and the history doesn't grow a loop.
        if (originIdx !== null && idx !== null && originIdx < idx) navigate(originIdx - idx);
        else navigate(to);
    };

    const pathname = origin?.pathname ?? to.split("?")[0];
    const label = getPageTitle(pathname) ?? origin?.label ?? routeLabel(pathname) ?? "Back";
    return { to, label, go };
}

/**
 * Names the current page, for Back links on pages opened from it and for
 * the browser tab. Use on pages whose name comes from data, like a
 * tracker's. Pass null while it's loading.
 */
export function usePageTitle(title: string | null | undefined) {
    const { pathname } = useLocation();
    useEffect(() => {
        if (title) setPageTitle(pathname, title);
    }, [pathname, title]);
}

/** The current page's name: its usePageTitle, or the route's label. */
export function useCurrentPageLabel(): string | null {
    useNavigationVersion();
    const { pathname } = useLocation();
    return getPageTitle(pathname) ?? routeLabel(pathname);
}
