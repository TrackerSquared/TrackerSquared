import { matchPath } from "react-router-dom";

// What each page is called, and the page its Back link falls back to when
// there's no history to return through (a new tab or a bookmark). Pages
// with a parent always show Back; the rest only when opened from another
// page by an in-app link. A new page adds one row; more specific patterns
// go first.

interface RouteMeta {
    path: string;
    label: string | ((params: Record<string, string | undefined>) => string);
    parent?: string;
}

const ROUTES: readonly RouteMeta[] = [
    { path: "/", label: "Dashboard" },
    { path: "/trackers/new", label: "Add tracker", parent: "/trackers" },
    { path: "/trackers/:slug", label: "Tracker", parent: "/trackers" },
    { path: "/trackers", label: "Trackers" },
    { path: "/datapoints", label: "Datapoints" },
    { path: "/analytics", label: "Analytics" },
    { path: "/automations", label: "Automations" },
    { path: "/targets", label: "Targets" },
    { path: "/pathways/routes", label: "Find a route", parent: "/pathways" },
    { path: "/pathways/joinable", label: "Joinable now", parent: "/pathways" },
    { path: "/pathways/browse", label: "Browse trackers", parent: "/pathways" },
    { path: "/pathways/tracker/:name", label: ({ name }) => name ?? "Tracker", parent: "/pathways/browse" },
    { path: "/pathways", label: "Pathways" },
    { path: "/settings", label: "Settings" },
    { path: "/welcome", label: "Welcome" },
];

function find(pathname: string) {
    for (const route of ROUTES) {
        const match = matchPath(route.path, pathname);
        if (match) return { route, params: match.params };
    }
    return null;
}

/** The page's default name, or null for an unknown path. */
export function routeLabel(pathname: string): string | null {
    const found = find(pathname);
    if (!found) return null;
    const { label } = found.route;
    return typeof label === "function" ? label(found.params) : label;
}

/** Where Back goes when there's no origin, or null for top-level pages. */
export function routeParent(pathname: string): string | null {
    return find(pathname)?.route.parent ?? null;
}
