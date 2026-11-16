import { Fragment, useEffect, useRef, useState } from "react";
import { AnimatedHeight } from "../common/AnimatedHeight";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { FullRoute, PathwayTracker } from "../../types/pathways";
import { formatCostShort, fullRouteStatus, hopCosts, threadState } from "../../utils/pathwayRequirements";
import { PathwayAvatar } from "./PathwayAvatar";
import { RouteStatusIcon, ThreadNote } from "./PathwayStatus";
import { RouteHop } from "./RouteHop";
import { ChevronDownIcon, ChevronRightIcon } from "../ui/icons";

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
            className={`bg-surface rounded-2xl border shadow-xs scroll-mt-24 ${hasClosed ? "opacity-70" : ""} ${
                highlighted
                    ? "border-accent ring-2 ring-focus/20"
                    : isBest
                      ? "border-accent-line"
                      : "border-line"
            }`}
        >
            {/* The whole header toggles on click; the chevron button is the
                keyboard and screen reader control. */}
            <div
                onClick={() => setOpen((v) => !v)}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 cursor-pointer rounded-2xl hover:bg-muted transition-colors"
            >
                <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {isBest && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-accent text-on-solid">Best</span>
                        )}
                        <span className="text-xs font-medium text-fg-muted">
                            From your <span className="font-semibold text-fg-secondary">{origin}</span> account
                        </span>
                        {unsureHop && (
                            <span className="text-xs">
                                <ThreadNote active={unsureHop.invite.active} />
                                {route.routes.length > 1 && (
                                    <span className="text-fg-subtle"> on {unsureHop.from} → {unsureHop.to}</span>
                                )}
                            </span>
                        )}
                    </div>
                    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Route">
                        {nodes.map((name, i) => (
                            <Fragment key={`${name}-${i}`}>
                                {i > 0 && (
                                    <li aria-hidden="true" className="text-fg-faint">
                                        <ChevronRightIcon className="w-3.5 h-3.5" strokeWidth={2.5} />
                                    </li>
                                )}
                                <li
                                    className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg text-xs font-semibold ${
                                        i === 0
                                            ? "bg-accent-soft text-accent-strong"
                                            : i === nodes.length - 1
                                              ? "bg-fg text-surface"
                                              : "bg-muted text-fg-secondary"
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
                        <div className="text-lg font-black text-fg leading-tight">{formatCostShort(route.total_cost)}</div>
                        <div className="text-[11px] text-fg-subtle">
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
                        className="p-1.5 rounded-lg text-fg-subtle hover:text-fg-secondary hover:bg-muted transition-colors cursor-pointer ml-auto sm:ml-0"
                    >
                        <ChevronDownIcon className={`w-4 h-4 transition-transform ${open ? "rotate-180" : ""}`} />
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
