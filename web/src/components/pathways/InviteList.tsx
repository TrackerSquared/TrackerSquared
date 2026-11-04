import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatedHeight } from "../common/AnimatedHeight";
import { usePathwayLinks, usePathwayTrackers } from "../../hooks/usePathways";
import type { Route } from "../../types/pathways";
import { formatCostShort, routeOutstanding, routeStatus, threadState } from "../../utils/pathwayRequirements";
import { pathwayTrackerPath, sortInvites } from "../../utils/pathwayDirectory";
import { UpdatedLabel } from "./PathwayChips";
import { RouteStatusIcon, ThreadNote } from "./PathwayStatus";
import { PathwayAvatar } from "./PathwayAvatar";
import { RouteRequirements } from "./RouteRequirements";

interface InviteListProps {
    routes: Route[];
    // "to" lists where each invite leads (recruits to); "from" lists who it
    // comes from (recruited from).
    show: "to" | "from";
    emptyText: string;
    // Show only the first few (the most useful, after sorting).
    limit?: number;
}

/**
 * A list of invites, one row each, expanding to show the full requirements
 * and the thread's own wording. Rows with personal progress show how close
 * you are; the rest show the cost as a new account.
 */
export function InviteList({ routes, show, emptyText, limit }: InviteListProps) {
    const links = usePathwayLinks();
    const { byName } = usePathwayTrackers();
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
    const sorted = useMemo(() => sortInvites(routes, show).slice(0, limit), [routes, show, limit]);

    if (sorted.length === 0) {
        return <p className="text-sm text-slate-500 dark:text-slate-400">{emptyText}</p>;
    }

    const toggle = (key: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    return (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 -my-1 -mx-2">
            {sorted.map((route) => {
                const name = route[show];
                const key = `${route.from}→${route.to}`;
                const isOpen = expanded.has(key);
                const other = byName.get(name);
                const status = routeStatus(route);
                const outstanding = routeOutstanding(route);

                const closed = threadState(route.invite.active) === "closed";

                return (
                    <li key={key} className={`py-1 ${closed ? "opacity-60" : ""}`}>
                        <button
                            type="button"
                            onClick={() => toggle(key)}
                            aria-expanded={isOpen}
                            className="w-full flex items-center gap-3 px-2 py-1.5 rounded-xl text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                        >
                            <PathwayAvatar name={name} abbr={other?.info.abbr} links={links} size="xs" />
                            <span className="min-w-0 flex-1">
                                <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{name}</span>
                                <span className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
                                    <ThreadNote active={route.invite.active} />
                                    <span className="truncate" title={route.invite.text}>
                                        {route.invite.text || "No details given"}
                                    </span>
                                </span>
                            </span>
                            <span className="shrink-0 flex items-center">
                                {route.progress ? (
                                    <RouteStatusIcon status={status} outstanding={outstanding} />
                                ) : (
                                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300" title="Account age needed, starting as a new account">
                                        {formatCostShort(route.cost)}
                                    </span>
                                )}
                            </span>
                            <svg
                                className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth="2"
                                stroke="currentColor"
                                aria-hidden="true"
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                            </svg>
                        </button>
                        <AnimatedHeight>
                            {isOpen && (
                                <div className="mt-2 mb-2 ml-12 mr-2 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-4">
                                    <RouteRequirements route={route} />
                                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 space-y-2">
                                        {route.invite.text && (
                                            <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">{route.invite.text}</p>
                                        )}
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                                            <UpdatedLabel updated={route.invite.updated} />
                                            <Link
                                                to={pathwayTrackerPath(name)}
                                                className="ml-auto font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                                            >
                                                Open {name} in Pathways →
                                            </Link>
                                            {!route.progress && (
                                                <span className="text-slate-400 dark:text-slate-500">
                                                    {formatCostShort(route.cost)} of account age as a new account
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </AnimatedHeight>
                    </li>
                );
            })}
        </ul>
    );
}
