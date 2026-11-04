import { Link } from "react-router-dom";
import type { Route } from "../../types/pathways";
import { formatCost, routeOutstanding, routeStatus } from "../../utils/pathwayRequirements";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { UpdatedLabel } from "./PathwayChips";
import { RouteStatusIcon, ThreadNote } from "./PathwayStatus";
import { RouteRequirements } from "./RouteRequirements";

interface RouteHopProps {
    hop: Route;
    index: number;
    // This hop's own cost in hours, not the running total.
    cost: number;
    isLast: boolean;
}

const DOT_COLORS = {
    ready: "bg-emerald-500 text-white ring-emerald-100 dark:ring-emerald-950",
    current: "bg-blue-600 text-white ring-blue-100 dark:ring-blue-950",
    later: "bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 ring-slate-200 dark:ring-slate-700",
};

/**
 * One step of a route, drawn on a vertical rail. The first step uses your
 * progress on the tracker you're in; later steps are as a new account on the
 * tracker you'd just joined, so they list the full requirements.
 */
export function RouteHop({ hop, index, cost, isLast }: RouteHopProps) {
    const personal = hop.progress != null;
    const status = routeStatus(hop);
    const dot = personal ? (status === "ready" ? DOT_COLORS.ready : DOT_COLORS.current) : DOT_COLORS.later;
    const costText = personal ? formatCost(cost, routeOutstanding(hop)) : `${formatCost(cost)} as a new account`;

    return (
        <li className="relative flex gap-4">
            <div className="flex flex-col items-center shrink-0">
                <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold ring-4 ${dot}`}>
                    {status === "ready" ? (
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-label="Ready">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                    ) : (
                        index + 1
                    )}
                </span>
                {!isLast && <span className="w-0.5 flex-1 min-h-[16px] mt-1 bg-slate-200 dark:bg-slate-700" />}
            </div>

            <div className={`min-w-0 flex-1 space-y-3 ${isLast ? "" : "pb-6"}`}>
                <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            <Link to={pathwayTrackerPath(hop.from)} className="hover:text-blue-600 dark:hover:text-blue-400">
                                {hop.from}
                            </Link>
                            <span className="mx-1.5 text-slate-400">→</span>
                            <Link to={pathwayTrackerPath(hop.to)} className="hover:text-blue-600 dark:hover:text-blue-400">
                                {hop.to}
                            </Link>
                        </h3>
                        {(status === "manual" || status === "blocked") && <RouteStatusIcon status={status} size="sm" />}
                        <span className="text-xs">
                            <ThreadNote active={hop.invite.active} />
                        </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium">{personal ? `From your ${hop.from} account` : `As a new ${hop.from} account`}</span>
                        <span className="mx-1.5">·</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{costText}</span>
                    </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-4">
                    <RouteRequirements route={hop} />
                    <div className="pt-3 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
                        {hop.invite.text && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">{hop.invite.text}</p>}
                        <div className="text-[11px]">
                            <UpdatedLabel updated={hop.invite.updated} />
                        </div>
                    </div>
                </div>
            </div>
        </li>
    );
}
