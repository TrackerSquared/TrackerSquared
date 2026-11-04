import { Fragment, useEffect, useRef, useState } from "react";
import { AnimatedHeight } from "../common/AnimatedHeight";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { FullRoute, PathwayTracker } from "../../types/pathways";
import { formatCostShort, fullRouteStatus, hopCosts, threadState } from "../../utils/pathwayRequirements";
import { PathwayAvatar } from "./PathwayAvatar";
import { RouteStatusIcon, ThreadNote } from "./PathwayStatus";
import { RouteHop } from "./RouteHop";

interface RouteCardProps {
    route: FullRoute;
    isBest: boolean;
    defaultOpen: boolean;
    // The route you came here for: scrolled to and outlined.
    highlighted?: boolean;
    links: PathwayLinks;
    byName: Map<string, PathwayTracker>;
}

// The trackers a route passes through, in order: where you start, then each
// tracker joined along the way.
function routeNodes(route: FullRoute): string[] {
    if (route.routes.length === 0) return [];
    return [route.routes[0].from, ...route.routes.map((r) => r.to)];
}

/**
 * One route to the destination, starting from one of your trackers. The
 * header shows the path and total; expanding it shows each hop.
 */
export function RouteCard({ route, isBest, defaultOpen, highlighted = false, links, byName }: RouteCardProps) {
    const [open, setOpen] = useState(defaultOpen);
    const ref = useRef<HTMLElement>(null);

    useEffect(() => {
        if (highlighted) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, [highlighted]);
    const nodes = routeNodes(route);
    const costs = hopCosts(route);
    const hops = route.routes.length;
    const origin = nodes[0];
    const status = fullRouteStatus(route);
    // The first hop whose thread isn't plainly open, to warn about it.
    const unsureHop = route.routes.find((r) => threadState(r.invite.active) !== "open");
    const hasClosed = route.routes.some((r) => threadState(r.invite.active) === "closed");

    return (
        <section
            ref={ref}
            className={`bg-white dark:bg-slate-900 rounded-2xl border shadow-xs scroll-mt-24 ${hasClosed ? "opacity-70" : ""} ${
                highlighted
                    ? "border-blue-400 dark:border-blue-600 ring-2 ring-blue-500/20"
                    : isBest
                      ? "border-blue-200 dark:border-blue-900/70"
                      : "border-slate-200 dark:border-slate-800"
            }`}
        >
            {/* The whole header toggles on click; the chevron button is the
                keyboard and screen reader control. */}
            <div
                onClick={() => setOpen((v) => !v)}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer rounded-2xl hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors"
            >
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {isBest && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-600 text-white">Best</span>
                        )}
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                            From your <span className="font-semibold text-slate-700 dark:text-slate-200">{origin}</span> account
                        </span>
                        {unsureHop && (
                            <span className="text-xs">
                                <ThreadNote active={unsureHop.invite.active} />
                                {route.routes.length > 1 && (
                                    <span className="text-slate-400 dark:text-slate-500"> on {unsureHop.from} → {unsureHop.to}</span>
                                )}
                            </span>
                        )}
                    </div>
                    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Route">
                        {nodes.map((name, i) => (
                            <Fragment key={`${name}-${i}`}>
                                {i > 0 && (
                                    <li aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                                        </svg>
                                    </li>
                                )}
                                <li
                                    className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg text-xs font-semibold ${
                                        i === 0
                                            ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300"
                                            : i === nodes.length - 1
                                              ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
                                              : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                    }`}
                                >
                                    <PathwayAvatar name={name} abbr={byName.get(name)?.info.abbr} links={links} size="2xs" />
                                    {name}
                                </li>
                            </Fragment>
                        ))}
                    </ol>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                    {status !== "in_progress" && <RouteStatusIcon status={status} />}
                    <div className="text-left sm:text-right">
                        <div className="text-lg font-black text-slate-900 dark:text-slate-100 leading-tight">{formatCostShort(route.total_cost)}</div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500">
                            account age · {hops} {hops === 1 ? "hop" : "hops"}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setOpen((v) => !v);
                        }}
                        aria-expanded={open}
                        aria-label={`${open ? "Hide" : "Show"} the steps from ${origin}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer ml-auto sm:ml-0"
                    >
                        <svg
                            className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="2"
                            stroke="currentColor"
                            aria-hidden="true"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                        </svg>
                    </button>
                </div>
            </div>
            <AnimatedHeight>
                {open && (
                    <ol className="px-4 sm:px-5 pb-5 pt-1">
                        {route.routes.map((hop, i) => (
                            <RouteHop key={`${hop.from}→${hop.to}`} hop={hop} index={i} cost={costs[i]} isLast={i === route.routes.length - 1} />
                        ))}
                    </ol>
                )}
            </AnimatedHeight>
        </section>
    );
}
