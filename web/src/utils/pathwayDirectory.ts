import type { FullRoute, PathwayTracker, Route } from "../types/pathways.ts";
import { parseTypes, routeStatus, threadState, type RouteStatus } from "./pathwayRequirements.ts";

// Filtering and sorting for the tracker directory and invite lists.

// Dataset entries keyed by lower-cased name. Our definition names don't always
// match the dataset's capitalisation ("MyAnonaMouse" vs "MyAnonamouse"), so
// they're matched ignoring case, the same as the backend does.
export function indexByLowerName<T extends { name: string }>(trackers: readonly T[]): Map<string, T> {
    const index = new Map<string, T>();
    for (const t of trackers) {
        const key = t.name.toLowerCase();
        if (!index.has(key)) index.set(key, t);
    }
    return index;
}

export function pathwayTrackerPath(name: string): string {
    return `/pathways/tracker/${encodeURIComponent(name)}`;
}

// The route finder for a destination. With `from`, the route starting from
// that tracker of yours is opened and scrolled to.
export function findRoutePath(name: string, from?: string): string {
    const params = new URLSearchParams({ to: name });
    if (from) params.set("from", from);
    return `/pathways/routes?${params.toString().replace(/\+/g, "%20")}`;
}

export type MembershipFilter = "all" | "member" | "not_member";
export type LinksFilter = "all" | "reachable" | "recruits";

export interface DirectoryFilters {
    query: string;
    type: string; // "all" or a category from parseTypes
    country: string; // "all", "none" for no country, or a country code
    membership: MembershipFilter;
    links: LinksFilter;
    inviteForums: boolean;
}

export const DEFAULT_DIRECTORY_FILTERS: DirectoryFilters = {
    query: "",
    type: "all",
    country: "all",
    membership: "all",
    links: "all",
    inviteForums: false,
};

export function filterDirectory(trackers: PathwayTracker[], filters: DirectoryFilters): PathwayTracker[] {
    const q = filters.query.trim().toLowerCase();
    return trackers.filter((t) => {
        if (q) {
            const haystack = `${t.name} ${t.info.abbr} ${t.info.type} ${t.info.description}`.toLowerCase();
            if (!haystack.includes(q)) return false;
        }
        if (filters.type !== "all" && !parseTypes(t.info.type).includes(filters.type)) return false;
        if (filters.country === "none" && t.info.country) return false;
        if (filters.country !== "all" && filters.country !== "none" && t.info.country !== filters.country) return false;
        if (filters.membership === "member" && !t.is_member) return false;
        if (filters.membership === "not_member" && t.is_member) return false;
        if (filters.links === "reachable" && t.num_routes_in === 0) return false;
        if (filters.links === "recruits" && t.num_routes_out === 0) return false;
        if (filters.inviteForums && !t.has_invite_forums) return false;
        return true;
    });
}

// Distinct values with how many trackers have each, most common first.
function countValues(values: string[]): { value: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    return [...counts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

export function collectTypes(trackers: PathwayTracker[]): { value: string; count: number }[] {
    return countValues(trackers.flatMap((t) => parseTypes(t.info.type)));
}

export function collectCountries(trackers: PathwayTracker[]): { value: string; count: number }[] {
    return countValues(trackers.map((t) => t.info.country).filter(Boolean));
}

const STATUS_RANK: Record<RouteStatus, number> = {
    ready: 0,
    manual: 1,
    in_progress: 2,
    blocked: 3,
    unknown: 4,
};

const isClosed = (r: Route) => (threadState(r.invite.active) === "closed" ? 1 : 0);

/**
 * Sorts invites so the most useful come first: ready ones, then manual-only,
 * then in progress, then ones with no personal progress. Closed threads go
 * last whatever their status, since they can't be used. Ties go by the
 * cheaper invite, then by the other tracker's name.
 */
export function sortInvites(routes: Route[], by: "to" | "from"): Route[] {
    return [...routes].sort(
        (a, b) =>
            isClosed(a) - isClosed(b) ||
            STATUS_RANK[routeStatus(a)] - STATUS_RANK[routeStatus(b)] ||
            a.cost - b.cost ||
            a[by].localeCompare(b[by], undefined, { sensitivity: "base" })
    );
}

const MEMBERSHIP_VALUES: MembershipFilter[] = ["member", "not_member"];
const LINKS_VALUES: LinksFilter[] = ["reachable", "recruits"];
const DIRECTORY_PARAMS = ["q", "type", "country", "member", "links", "forums"] as const;

// Reads the directory filters from the URL. Unknown values fall back to "all".
export function directoryFiltersFromParams(params: URLSearchParams): DirectoryFilters {
    const membership = params.get("member") as MembershipFilter | null;
    const links = params.get("links") as LinksFilter | null;
    return {
        query: params.get("q") ?? "",
        type: params.get("type") || "all",
        country: params.get("country") || "all",
        membership: membership && MEMBERSHIP_VALUES.includes(membership) ? membership : "all",
        links: links && LINKS_VALUES.includes(links) ? links : "all",
        inviteForums: params.get("forums") === "true",
    };
}

// Writes the directory filters into a copy of the URL params, leaving out
// defaults and keeping unrelated params.
export function applyDirectoryFiltersToParams(prev: URLSearchParams, filters: DirectoryFilters): URLSearchParams {
    const next = new URLSearchParams(prev);
    for (const p of DIRECTORY_PARAMS) next.delete(p);
    if (filters.query) next.set("q", filters.query);
    if (filters.type !== "all") next.set("type", filters.type);
    if (filters.country !== "all") next.set("country", filters.country);
    if (filters.membership !== "all") next.set("member", filters.membership);
    if (filters.links !== "all") next.set("links", filters.links);
    if (filters.inviteForums) next.set("forums", "true");
    return next;
}

export interface JoinableGroup {
    to: string;
    routes: Route[];
}

export interface JoinableOptions {
    // Pathways trackers by name, for membership and type.
    byName: Map<string, PathwayTracker>;
    showMembers: boolean;
    type: string; // "all" or a category from parseTypes
}

function groupByDestination(routes: Route[]): JoinableGroup[] {
    const groups = new Map<string, Route[]>();
    for (const r of routes) {
        const list = groups.get(r.to) ?? [];
        list.push(r);
        groups.set(r.to, list);
    }
    return [...groups.entries()]
        .map(([to, list]) => ({
            to,
            // Closed threads last, then by name.
            routes: [...list].sort((a, b) => isClosed(a) - isClosed(b) || a.from.localeCompare(b.from, undefined, { sensitivity: "base" })),
        }))
        .sort((a, b) => a.to.localeCompare(b.to, undefined, { sensitivity: "base" }));
}

export type JoinableSort = "recruits" | "invites" | "name";

export const JOINABLE_SORTS: JoinableSort[] = ["recruits", "invites", "name"];

export interface JoinableRow {
    to: string;
    tracker?: PathwayTracker;
    // Ready invites first, then manual-only; closed threads last in each.
    routes: Route[];
    // Ready if any invite is ready, otherwise only manual checks are left.
    status: "ready" | "manual";
    // Every invite here has a closed thread.
    closed: boolean;
}

const nameOrder = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

/**
 * One row per tracker you could apply to now, for the Joinable now list.
 * Rows whose threads are all closed go last, then manual-only ones; the rest
 * follow `sort`, then the name.
 */
export function joinableRows(routes: Route[], options: JoinableOptions & { sort: JoinableSort }): JoinableRow[] {
    const byDest = new Map<string, Route[]>();
    for (const r of routes) {
        const status = routeStatus(r);
        if (status !== "ready" && status !== "manual") continue;
        const dest = options.byName.get(r.to);
        if (!options.showMembers && dest?.is_member) continue;
        if (options.type !== "all" && !parseTypes(dest?.info.type).includes(options.type)) continue;
        const list = byDest.get(r.to) ?? [];
        list.push(r);
        byDest.set(r.to, list);
    }

    const statusRank = (r: Route) => (routeStatus(r) === "ready" ? 0 : 1);
    const rows: JoinableRow[] = [...byDest.entries()].map(([to, list]) => {
        const sorted = [...list].sort((a, b) => statusRank(a) - statusRank(b) || isClosed(a) - isClosed(b) || nameOrder(a.from, b.from));
        return {
            to,
            tracker: options.byName.get(to),
            routes: sorted,
            status: sorted.some((r) => routeStatus(r) === "ready") ? "ready" : "manual",
            closed: sorted.every((r) => isClosed(r) === 1),
        };
    });

    const bySort = (a: JoinableRow, b: JoinableRow) => {
        switch (options.sort) {
            case "recruits":
                return (b.tracker?.num_routes_out ?? 0) - (a.tracker?.num_routes_out ?? 0);
            case "invites":
                return b.routes.length - a.routes.length;
            case "name":
                return 0;
        }
    };
    return rows.sort(
        (a, b) =>
            Number(a.closed) - Number(b.closed) ||
            (a.status === "ready" ? 0 : 1) - (b.status === "ready" ? 0 : 1) ||
            bySort(a, b) ||
            nameOrder(a.to, b.to)
    );
}

/**
 * Splits joinable invites into those ready now and those where only manual
 * checks are left, grouped by destination. A route counts as ready only when
 * its class is held too, whatever the server sent.
 */
export function groupJoinable(routes: Route[], options: JoinableOptions): { ready: JoinableGroup[]; manual: JoinableGroup[] } {
    const kept = routes.filter((r) => {
        const dest = options.byName.get(r.to);
        if (!options.showMembers && dest?.is_member) return false;
        if (options.type !== "all" && !parseTypes(dest?.info.type).includes(options.type)) return false;
        return true;
    });
    return {
        ready: groupByDestination(kept.filter((r) => routeStatus(r) === "ready")),
        manual: groupByDestination(kept.filter((r) => routeStatus(r) === "manual")),
    };
}

function byRoutesOutThenName(a: { name: string; routesOut: number }, b: { name: string; routesOut: number }): number {
    return b.routesOut - a.routesOut || a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

// The n joinable destinations that open the most doors: those with the most
// official invite routes out, then by name.
export function topJoinable(groups: JoinableGroup[], byName: Map<string, PathwayTracker>, n: number): JoinableGroup[] {
    return [...groups]
        .sort((a, b) =>
            byRoutesOutThenName(
                { name: a.to, routesOut: byName.get(a.to)?.num_routes_out ?? 0 },
                { name: b.to, routesOut: byName.get(b.to)?.num_routes_out ?? 0 }
            )
        )
        .slice(0, n);
}

// The n trackers you're in that recruit to the most others, leaving out
// ones that recruit to none.
export function topRecruiters(trackers: PathwayTracker[], n: number): PathwayTracker[] {
    return trackers
        .filter((t) => t.is_member && t.num_routes_out > 0)
        .sort((a, b) => byRoutesOutThenName({ name: a.name, routesOut: a.num_routes_out }, { name: b.name, routesOut: b.num_routes_out }))
        .slice(0, n);
}

// Moves routes with a closed thread on any step after the rest, keeping the
// order otherwise, so a closed route is never shown as the best one.
export function closedRoutesLast(routes: FullRoute[]): FullRoute[] {
    const hasClosed = (r: FullRoute) => (r.routes.some((hop) => isClosed(hop) === 1) ? 1 : 0);
    return [...routes].sort((a, b) => hasClosed(a) - hasClosed(b));
}

// Where an old /pathways link (from before the dashboard) now lives, or null
// for the dashboard itself. "?to=" and "?tab=search" were the route finder.
export function legacyPathwaysPath(params: URLSearchParams): string | null {
    const tab = params.get("tab");
    const page = tab === "joinable" ? "joinable" : tab === "browse" ? "browse" : tab === "search" || params.has("to") ? "routes" : null;
    if (!page) return null;
    const rest = new URLSearchParams(params);
    rest.delete("tab");
    const query = rest.toString().replace(/\+/g, "%20");
    return `/pathways/${page}${query ? `?${query}` : ""}`;
}
