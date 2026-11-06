import { usePreviousDataDim } from "../../hooks/usePreviousDataDim";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getApiErrorMessage } from "../../api/client";
import { useSettings } from "../../context/SettingsContext";
import { useJoinable, usePathwayLinks, usePathwayTrackers, type PathwayLinks } from "../../hooks/usePathways";
import { usePathwayFilters } from "../../hooks/usePathwayFilters";
import type { PathwayTracker, Route } from "../../types/pathways";
import type { UnitSystemOption } from "../../types/settings";
import {
    JOINABLE_SORTS,
    collectTypes,
    findRoutePath,
    joinableRows,
    pathwayTrackerPath,
    type JoinableRow,
    type JoinableSort,
} from "../../utils/pathwayDirectory";
import { flattenRequirements, inviteContext, manualChecks, routeStatus } from "../../utils/pathwayRequirements";
import { CustomSelect } from "../common/CustomSelect";
import { CountBadge, SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { ErrorBanner } from "../ui/ErrorBanner";
import { UserGroupBadgeIcon } from "../tracker/ProgressionIcons";
import { FilterToggle } from "./FilterControls";
import { UpdatedLabel } from "./PathwayChips";
import { RouteStatusIcon, ThreadNote } from "./PathwayStatus";
import { PathwayAvatar } from "./PathwayAvatar";
import { PathwayTrackerTable } from "./PathwayTrackerTable";
import { buttonClass } from "../ui/buttonStyles";

const SORT_LABELS: Record<JoinableSort, string> = {
    recruits: "Recruits most",
    invites: "Most invites",
    name: "Name",
};

// The things an invite asks you to check yourself, e.g. a screenshot.
function checksFor(route: Route, unitSystem: UnitSystemOption): string[] {
    return manualChecks(flattenRequirements(route.invite.metric_requirements, inviteContext(route), unitSystem)).map((m) => m.label);
}

// One invite into the tracker, from one of yours.
function InviteBlock({ route, links, abbr }: { route: Route; links: PathwayLinks; abbr?: string }) {
    const { settings } = useSettings();
    const held = route.progress?.group_progression.find((g) => g.is_met);
    const checks = checksFor(route, settings.unitSystem);

    return (
        <li className="flex gap-3 p-3">
            <PathwayAvatar name={route.from} abbr={abbr} links={links} size="2xs" />
            <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                        From your <span className="font-semibold text-slate-800 dark:text-slate-200">{route.from}</span> account
                    </span>
                    {held && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <UserGroupBadgeIcon className="w-3 h-3" />
                            {held.name}
                        </span>
                    )}
                    <span className="text-[11px]">
                        <ThreadNote active={route.invite.active} />
                    </span>
                </div>
                {route.invite.text && <p className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-pre-line">{route.invite.text}</p>}
                {checks.length > 0 && (
                    <ul className="space-y-0.5">
                        {checks.map((label) => (
                            <li key={label} className="text-[11px] text-sky-700 dark:text-sky-300">
                                Check yourself: <span className="font-semibold">{label}</span>
                            </li>
                        ))}
                    </ul>
                )}
                <div className="text-[11px]">
                    <UpdatedLabel updated={route.invite.updated} />
                </div>
            </div>
            <div className="shrink-0 flex flex-col items-end justify-between gap-2">
                <RouteStatusIcon status={routeStatus(route)} size="sm" />
                <Link to={findRoutePath(route.to, route.from)} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
                    See route →
                </Link>
            </div>
        </li>
    );
}

// "Joinable now": every tracker you could apply to from the ones you're in,
// in one list. Ones that need manual checks come after those that are ready,
// and ones whose threads are all closed come last.
export function JoinableList() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { filters, setFilters } = usePathwayFilters();
    const { settings } = useSettings();
    const { trackers, byName } = usePathwayTrackers();
    const links = usePathwayLinks();
    const { routes, isLoading, isPlaceholderData, error, refetch } = useJoinable({
        activeOnly: filters.activeOnly,
        inviteForumsOnly: filters.inviteForumsOnly,
    });
    const previousDataDim = usePreviousDataDim(isPlaceholderData);

    const type = searchParams.get("type") || "all";
    const showMembers = searchParams.get("show_members") === "true";
    const sortParam = searchParams.get("sort") as JoinableSort | null;
    const sort: JoinableSort = sortParam && JOINABLE_SORTS.includes(sortParam) ? sortParam : "recruits";
    const setParam = (key: string, value: string | null) =>
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev);
                if (value) next.set(key, value);
                else next.delete(key);
                return next;
            },
            { replace: true }
        );

    const types = useMemo(() => collectTypes(trackers), [trackers]);
    const rows = useMemo(() => joinableRows(routes, { byName, showMembers, type, sort }), [routes, byName, showMembers, type, sort]);
    const rowByName = useMemo(() => new Map(rows.map((r) => [r.to, r])), [rows]);
    const shown = useMemo(() => rows.flatMap((r) => (r.tracker ? [r.tracker] : [])), [rows]);
    const readyCount = rows.filter((r) => r.status === "ready").length;
    const manualCount = rows.length - readyCount;
    const isFiltered = filters.activeOnly || filters.inviteForumsOnly || type !== "all";

    const rowFor = (t: PathwayTracker) => rowByName.get(t.name) as JoinableRow;

    const note = (t: PathwayTracker) => {
        const row = rowFor(t);
        if (row.closed) return <ThreadNote active="closed" />;
        if (row.status === "manual") {
            const checks = [...new Set(row.routes.flatMap((r) => checksFor(r, settings.unitSystem)))];
            return <span className="text-sky-700 dark:text-sky-300">Check yourself: {checks.join(", ") || "see the invite"}</span>;
        }
        return null;
    };

    return (
        <SectionCard
            title="Trackers you can join"
            badge={!isLoading && <CountBadge count={rows.length} noun="tracker" />}
            subtitle={
                isLoading
                    ? "Every tracker you could apply to now from the ones you're in"
                    : `${readyCount} ready${manualCount > 0 ? ` · ${manualCount} need manual checks` : ""}`
            }
            className={previousDataDim}
        >
            <div className="flex flex-wrap items-center gap-2">
                <FilterToggle
                    pressed={filters.inviteForumsOnly}
                    onChange={(inviteForumsOnly) => setFilters({ ...filters, inviteForumsOnly })}
                    title="Only from trackers where your current class can see the invite forums"
                >
                    Invite forum access
                </FilterToggle>
                <FilterToggle
                    pressed={filters.activeOnly}
                    onChange={(activeOnly) => setFilters({ ...filters, activeOnly })}
                    title="Skip threads marked closed, limited or unknown"
                >
                    Open threads only
                </FilterToggle>
                <FilterToggle pressed={showMembers} onChange={(on) => setParam("show_members", on ? "true" : null)}>
                    Include trackers I'm in
                </FilterToggle>
                <CustomSelect
                    value={type}
                    onChange={(v) => setParam("type", v === "all" ? null : v)}
                    options={[{ value: "all", label: "All types" }, ...types.map((t) => ({ value: t.value, label: t.value, meta: t.count }))]}
                    highlighted={type !== "all"}
                    searchable
                    size="sm"
                    aria-label="Type"
                />
                <CustomSelect<JoinableSort>
                    value={sort}
                    onChange={(v) => setParam("sort", v === "recruits" ? null : v)}
                    options={JOINABLE_SORTS.map((s) => ({ value: s, label: SORT_LABELS[s] }))}
                    prefix="Sort:"
                    size="sm"
                    className="sm:ml-auto"
                    aria-label="Sort"
                />
            </div>

            {error && routes.length === 0 ? (
                <ErrorBanner message={`Couldn't load joinable invites: ${getApiErrorMessage(error)}`} onAction={() => refetch()} />
            ) : isLoading ? (
                <SectionSkeleton />
            ) : shown.length === 0 ? (
                <SectionEmpty
                    message={
                        isFiltered
                            ? "Nothing you could apply to now matches these filters."
                            : "Nothing is fully met yet. Search for a tracker to see how close you are."
                    }
                    action={
                        <Link to="/pathways/routes" className={buttonClass("secondary")}>
                            Find a route
                        </Link>
                    }
                />
            ) : (
                <PathwayTrackerTable
                    trackers={shown}
                    links={links}
                    stats={[
                        {
                            label: "From",
                            align: "left",
                            width: "w-28",
                            hideOnMobile: true,
                            value: (t) => (
                                <span className="flex flex-wrap gap-1">
                                    {[...new Set(rowFor(t).routes.map((r) => r.from))].map((from) => (
                                        <span key={from} title={from}>
                                            <PathwayAvatar name={from} abbr={byName.get(from)?.info.abbr} links={links} size="2xs" />
                                        </span>
                                    ))}
                                </span>
                            ),
                        },
                        { label: "Recruits", value: (t) => t.num_routes_out },
                    ]}
                    note={note}
                    trailing={(t) => (rowFor(t).closed ? null : <RouteStatusIcon status={rowFor(t).status} size="sm" />)}
                    dimmed={(t) => rowFor(t).closed}
                    expand={(t) => (
                        <div className="ml-8 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                                {rowFor(t).routes.map((route) => (
                                    <InviteBlock key={`${route.from}→${route.to}`} route={route} links={links} abbr={byName.get(route.from)?.info.abbr} />
                                ))}
                            </ul>
                            <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 text-right">
                                <Link to={pathwayTrackerPath(t.name)} className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline">
                                    Open {t.name} in Pathways →
                                </Link>
                            </div>
                        </div>
                    )}
                />
            )}
        </SectionCard>
    );
}
