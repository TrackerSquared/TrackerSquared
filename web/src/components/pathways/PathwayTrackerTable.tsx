import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { PathwayTracker } from "../../types/pathways";
import { pathwayTrackerPath } from "../../utils/pathwayDirectory";
import { parseTypes } from "../../utils/pathwayRequirements";
import { AnimatedHeight } from "../common/AnimatedHeight";
import { InviteForumsChip, InviteForumsMark, MemberChip } from "./PathwayChips";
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
    // More classes for the column. The table is a size container, so these
    // can follow its width, e.g. "hidden @xl:block".
    className?: string;
    // Sits beside the name, before the free space, instead of at the right,
    // in the muted detail style. For facts about you rather than the tracker.
    leading?: boolean;
    // The cell holds its own links or buttons, which sit above the row's
    // link instead of inside it.
    interactive?: boolean;
}

interface PathwayTrackerTableProps {
    trackers: PathwayTracker[];
    links: PathwayLinks;
    // Columns at the right, e.g. how many trackers each recruits to.
    stats: TrackerStatColumn[];
    // Leave out chips that a list already implies, e.g. "Member" in a list
    // of trackers you're in.
    showMember?: boolean;
    // "icon" shows it as a small icon instead of a chip.
    showInviteForums?: boolean | "icon";
    // The Type and Since columns, which matter less for trackers you're in.
    showType?: boolean;
    showSince?: boolean;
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
const HEADER_TEXT = "whitespace-nowrap text-3xs font-semibold uppercase tracking-wider text-fg-subtle";

function statCell(s: TrackerStatColumn): string {
    return `${s.width ?? "w-20"} shrink-0 ${s.align === "left" ? "text-left" : "text-right"} ${s.hideOnMobile ? "hidden sm:block" : ""} ${s.className ?? ""} ${s.interactive ? "relative z-10 pointer-events-none [&_a]:pointer-events-auto" : ""}`;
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
    showType = true,
    showSince = true,
    linkTo = (t) => pathwayTrackerPath(t.name),
    note,
    trailing,
    expand,
    dimmed,
}: PathwayTrackerTableProps) {
    const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
    // Links can't nest, so with an interactive cell the row's link is laid
    // over the row instead of wrapping it.
    const overlayLink = stats.some((s) => s.interactive);
    // With leading columns the free space goes after them, so they stay next
    // to the name. The name still takes nearly all of it until it's capped.
    const leading = stats.filter((s) => s.leading);
    const trailingStats = stats.filter((s) => !s.leading);
    const nameCell = leading.length > 0 ? "flex-[100] min-w-0 max-w-72" : "flex-1 min-w-0";
    const spacer = leading.length > 0 && <span className="flex-1" aria-hidden="true" />;
    const toggle = (name: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
        });

    return (
        <div className="-mx-2 @container">
            <div className={`flex items-center gap-3 px-2 pb-2 border-b border-line-subtle ${HEADER_TEXT}`}>
                <span className={nameCell}>Tracker</span>
                {leading.map((s) => (
                    <span key={s.label} className={statCell(s)}>
                        {s.label}
                    </span>
                ))}
                {showType && <span className={TYPE_CELL}>Type</span>}
                {showSince && <span className={SINCE_CELL}>Since</span>}
                {spacer}
                {trailingStats.map((s) => (
                    <span key={s.label} className={statCell(s)}>
                        {s.label}
                    </span>
                ))}
                {trailing && <span className={TRAILING_CELL} aria-hidden="true" />}
                <span className="w-4 shrink-0" aria-hidden="true" />
            </div>
            <ul className="divide-y divide-line-subtle">
                {trackers.map((t) => {
                    const types = parseTypes(t.info.type).join(", ");
                    const isOpen = expanded.has(t.name);
                    const noteContent = note?.(t);
                    const rowClass = "w-full flex items-center gap-3 px-2 py-2.5 rounded-xl text-left hover:bg-muted transition-colors";
                    const cells = (
                        <>
                            <span className={`${nameCell} flex items-center gap-2.5`}>
                                <PathwayAvatar name={t.name} abbr={t.info.abbr} links={links} size="xs" />
                                <span className="min-w-0">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                        <span className="text-sm font-semibold text-fg truncate">{t.name}</span>
                                        {t.info.abbr && t.info.abbr !== t.name && (
                                            <span className="text-2xs font-medium text-fg-subtle shrink-0">{t.info.abbr}</span>
                                        )}
                                        {showMember && t.is_member && <MemberChip />}
                                        {showInviteForums && t.has_invite_forums && (showInviteForums === "icon" ? <InviteForumsMark /> : <InviteForumsChip />)}
                                    </span>
                                    {noteContent && <span className="block text-2xs mt-0.5 truncate">{noteContent}</span>}
                                </span>
                            </span>
                            {leading.map((s) => (
                                <span key={s.label} className={`${statCell(s)} text-xs text-fg-muted truncate`}>
                                    {s.value(t)}
                                </span>
                            ))}
                            {showType && (
                                <span className={`${TYPE_CELL} text-xs text-fg-muted truncate`} title={types || undefined}>
                                    {types || "—"}
                                </span>
                            )}
                            {showSince && (
                                <span className={`${SINCE_CELL} text-xs text-fg-muted tabular-nums truncate`} title={t.info.birthdate || undefined}>
                                    {t.info.birthdate || "—"}
                                </span>
                            )}
                            {spacer}
                            {trailingStats.map((s) => (
                                <span key={s.label} className={`${statCell(s)} text-sm font-bold text-fg tabular-nums`}>
                                    {s.value(t)}
                                </span>
                            ))}
                            {trailing && <span className={TRAILING_CELL}>{trailing(t)}</span>}
                            <svg
                                className={`w-4 h-4 text-fg-faint shrink-0 transition-transform ${expand && isOpen ? "rotate-180" : ""}`}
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
                            ) : overlayLink ? (
                                <div className={`${rowClass} relative`}>
                                    {cells}
                                    <Link
                                        to={linkTo(t)}
                                        aria-label={t.name}
                                        className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                                    />
                                </div>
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
