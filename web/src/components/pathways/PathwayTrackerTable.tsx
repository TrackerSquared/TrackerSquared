import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { PathwayTracker } from "../../types/pathways";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { parseTypes } from "../../utils/pathwayRequirements";
import { AnimatedHeight } from "../common/AnimatedHeight";
import { InviteForumsChip, MemberChip } from "./PathwayChips";
import { PathwayAvatar } from "./PathwayAvatar";

export interface TrackerStatColumn {
    label: string;
    value: (tracker: PathwayTracker) => ReactNode;
    // Numbers sit right-aligned in a narrow column by default.
    align?: "left" | "right";
    // A width class for the column, e.g. "w-28".
    width?: string;
    // Leave the column out on small screens.
    hideOnMobile?: boolean;
}

interface PathwayTrackerTableProps {
    trackers: PathwayTracker[];
    links: PathwayLinks;
    // Columns at the right, e.g. how many trackers each recruits to.
    stats: TrackerStatColumn[];
    // Leave out chips that a list already implies, e.g. "Member" in a list
    // of trackers you're in.
    showMember?: boolean;
    showInviteForums?: boolean;
    // The Type and Since columns, which matter less for trackers you're in.
    showDetails?: boolean;
    // Where each row leads. Defaults to the tracker's own page. Ignored when
    // rows expand.
    linkTo?: (tracker: PathwayTracker) => string;
    // A second line under the name, e.g. what's left to check.
    note?: (tracker: PathwayTracker) => ReactNode;
    // Drawn before the chevron, e.g. a status icon.
    trailing?: (tracker: PathwayTracker) => ReactNode;
    // Makes each row expand to show this, instead of linking away.
    expand?: (tracker: PathwayTracker) => ReactNode;
    // Fades a row, e.g. one whose threads are all closed.
    dimmed?: (tracker: PathwayTracker) => boolean;
}

// Shared widths, so the header lines up with every row.
const TYPE_CELL = "hidden sm:block w-36 shrink-0";
const SINCE_CELL = "hidden sm:block w-14 shrink-0";
const TRAILING_CELL = "w-5 shrink-0 flex justify-center";
const HEADER_TEXT = "whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500";

function statCell(s: TrackerStatColumn): string {
    return `${s.width ?? "w-20"} shrink-0 ${s.align === "left" ? "text-left" : "text-right"} ${s.hideOnMobile ? "hidden sm:block" : ""}`;
}

// Trackers from the dataset as aligned columns. Each row links to the
// tracker's page, or expands in place when `expand` is given. Type and year
// drop out on small screens.
export function PathwayTrackerTable({
    trackers,
    links,
    stats,
    showMember = true,
    showInviteForums = true,
    showDetails = true,
    linkTo = (t) => pathwayTrackerPath(t.name),
    note,
    trailing,
    expand,
    dimmed,
}: PathwayTrackerTableProps) {
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
    const toggle = (name: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
        });

    return (
        <div className="-mx-2">
            <div className={`flex items-center gap-3 px-2 pb-2 border-b border-slate-100 dark:border-slate-800 ${HEADER_TEXT}`}>
                <span className="flex-1 min-w-0">Tracker</span>
                {showDetails && (
                    <>
                        <span className={TYPE_CELL}>Type</span>
                        <span className={SINCE_CELL}>Since</span>
                    </>
                )}
                {stats.map((s) => (
                    <span key={s.label} className={statCell(s)}>
                        {s.label}
                    </span>
                ))}
                {trailing && <span className={TRAILING_CELL} aria-hidden="true" />}
                <span className="w-4 shrink-0" aria-hidden="true" />
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {trackers.map((t) => {
                    const types = parseTypes(t.info.type).join(", ");
                    const isOpen = expanded.has(t.name);
                    const noteContent = note?.(t);
                    const rowClass = "w-full flex items-center gap-3 px-2 py-2.5 rounded-xl text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors";
                    const cells = (
                        <>
                            <span className="flex-1 min-w-0 flex items-center gap-2.5">
                                <PathwayAvatar name={t.name} abbr={t.info.abbr} links={links} size="xs" />
                                <span className="min-w-0">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{t.name}</span>
                                        {t.info.abbr && t.info.abbr !== t.name && (
                                            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">{t.info.abbr}</span>
                                        )}
                                        {showMember && t.is_member && <MemberChip />}
                                        {showInviteForums && t.has_invite_forums && <InviteForumsChip />}
                                    </span>
                                    {noteContent && <span className="block text-[11px] mt-0.5 truncate">{noteContent}</span>}
                                </span>
                            </span>
                            {showDetails && (
                                <>
                                    <span className={`${TYPE_CELL} text-xs text-slate-500 dark:text-slate-400 truncate`} title={types || undefined}>
                                        {types || "—"}
                                    </span>
                                    <span className={`${SINCE_CELL} text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate`} title={t.info.birthdate || undefined}>
                                        {t.info.birthdate || "—"}
                                    </span>
                                </>
                            )}
                            {stats.map((s) => (
                                <span key={s.label} className={`${statCell(s)} text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums`}>
                                    {s.value(t)}
                                </span>
                            ))}
                            {trailing && <span className={TRAILING_CELL}>{trailing(t)}</span>}
                            <svg
                                className={`w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0 transition-transform ${expand && isOpen ? "rotate-180" : ""}`}
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth="2"
                                stroke="currentColor"
                                aria-hidden="true"
                            >
                                <path strokeLinecap="round" strokeLinejoin="round" d={expand ? "m19.5 8.25-7.5 7.5-7.5-7.5" : "m8.25 4.5 7.5 7.5-7.5 7.5"} />
                            </svg>
                        </>
                    );

                    return (
                        <li key={t.name} className={dimmed?.(t) ? "opacity-60" : ""}>
                            {expand ? (
                                <>
                                    <button type="button" onClick={() => toggle(t.name)} aria-expanded={isOpen} className={`${rowClass} cursor-pointer`}>
                                        {cells}
                                    </button>
                                    <AnimatedHeight>{isOpen && <div className="px-2 pb-3">{expand(t)}</div>}</AnimatedHeight>
                                </>
                            ) : (
                                <Link to={linkTo(t)} className={rowClass}>
                                    {cells}
                                </Link>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
