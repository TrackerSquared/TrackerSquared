import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { useCurrentPageLabel } from "../../hooks/useBack";
import {
    getOrigin,
    getPageTitle,
    resolveOrigin,
    setOrigin,
    type EntrySnapshot,
} from "../../utils/navigationOrigins";
import { routeLabel } from "../../utils/routeMeta";
import { APP_NAME } from "./BrandMark";

// Records which page each history entry was opened from, for useBack, and
// keeps the browser tab's title on the current page's name. Renders nothing;
// sits once inside the router.
export function NavigationTracker() {
    const location = useLocation();
    const action = useNavigationType();
    const prevRef = useRef<{ key: string; entry: EntrySnapshot } | null>(null);

    // A layout effect so a page that reads its origin on its first render is
    // corrected before it paints.
    useLayoutEffect(() => {
        const prev = prevRef.current;
        if (prev?.key === location.key) return;
        const idx = window.history.state?.idx;
        const entry: EntrySnapshot = {
            pathname: location.pathname,
            search: location.search,
            idx: typeof idx === "number" ? idx : null,
        };
        const state = location.state as { navRoot?: unknown } | null;
        const origin = resolveOrigin({
            action,
            prev: prev?.entry ?? null,
            prevOrigin: prev ? (getOrigin(prev.key) ?? null) : null,
            prevLabel: prev ? (getPageTitle(prev.entry.pathname) ?? routeLabel(prev.entry.pathname)) : null,
            pathname: location.pathname,
            existing: getOrigin(location.key),
            navRoot: state?.navRoot === true,
        });
        if (getOrigin(location.key) !== origin) setOrigin(location.key, origin);
        prevRef.current = { key: location.key, entry };
    }, [location, action]);

    const label = useCurrentPageLabel();
    useEffect(() => {
        document.title = label && label !== "Dashboard" ? `${label} · ${APP_NAME}` : APP_NAME;
    }, [label]);

    return null;
}
