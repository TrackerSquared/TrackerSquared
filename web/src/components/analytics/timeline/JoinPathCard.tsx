import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import type { Tracker } from "../../../types/tracker";
import type { PathwayTracker } from "../../../types/pathways";
import {
    buildJoinForest,
    groupJoinRoots,
    layoutTree,
    lineageOf,
    longestChain,
    trackersThrough,
    type JoinGroup,
    type JoinNode,
    type PlacedNode,
    type TreeLayout,
} from "../../../utils/joinTree";
import { JOIN_METHODS, joinMethodLabel, joinSummary } from "../../../utils/join";
import { routeStatus } from "../../../utils/pathwayRequirements";
import { useJoinSourceName } from "../../../hooks/useJoinSourceName";
import { useDefinitions } from "../../../hooks/useDefinitions";
import { useJoinable, usePathwayTrackers } from "../../../hooks/usePathways";
import { formatDate, formatRelativeTime } from "../../../utils/format";
import { trackerPath } from "../../../utils/trackers";
import { CountBadge, SectionCard } from "../../ui/SectionCard";
import { TrackerAvatar } from "../../ui/TrackerAvatar";
import { JoinMethodIcon } from "../../tracker/JoinMethodIcon";

// Spacing on the tree, in px: each leaf gets a slot across, each level a row down.
const SLOT = 68;
const LEVEL = 84;
const NODE = 44;
const GROUP_NODE = 36;
const YOU_NODE = 40;
// Room under a method node for its label, so its lines start below it.
const GROUP_LABEL = 18;
const HOVER_W = 288;

// Each way through another tracker gets its own colour, on the line and in the key.
const TONE: Partial<Record<JoinGroup, string>> = {
    invite: "tone-viz-1",
    recruitment: "tone-viz-6",
};

const editJoinPath = (slug: string) => `${trackerPath({ slug })}?edit=join`;

// The tree as drawn: you at the top, then each way of joining, then the
// trackers got that way and those that came through them. Synthetic slugs
// start with "@", which a tracker slug can't.
type ViewNode =
    | { kind: "you"; slug: string; children: ViewNode[] }
    | { kind: "group"; slug: string; group: JoinGroup; roots: JoinNode<Tracker>[]; children: ViewNode[] }
    | { kind: "tracker"; slug: string; node: JoinNode<Tracker>; children: ViewNode[] };

const toView = (node: JoinNode<Tracker>): ViewNode => ({ kind: "tracker", slug: node.slug, node, children: node.children.map(toView) });

// What the hover card is about: a node in the tree, or a tracker in the
// "not set" row.
type Hovered = { view: ViewNode } | { unset: Tracker };

// What Pathways says about joining from one tracker: the trackers you're not
// in that you could apply to now, and those with only manual checks left.
interface Openings {
    ready: string[];
    manual: string[];
}

type HoverHandler = (e: { currentTarget: Element }) => void;

interface JoinPathCardProps {
    trackers: Tracker[];
    // The tracker picked in the timeline's filter: its path is highlighted.
    selectedSlug: string;
}

// How you got into each tracker, as one tree: you, the ways you joined, then
// each tracker under the one its invite or recruitment came through. Nodes are
// icons; hovering one shows its details and what Pathways says it opens up,
// and highlights its path.
export function JoinPathCard({ trackers, selectedSlug }: JoinPathCardProps) {
    const { definitions } = useDefinitions();
    const { findByName } = usePathwayTrackers();
    const { routes: joinable } = useJoinable({ activeOnly: true, inviteForumsOnly: false });
    const [hovered, setHovered] = useState<{ target: Hovered; rect: DOMRect } | null>(null);
    const unhover = useCallback(() => setHovered(null), []);
    const hover =
        (target: Hovered): HoverHandler =>
        (e) =>
            setHovered({ target, rect: e.currentTarget.getBoundingClientRect() });

    const forest = useMemo(() => buildJoinForest(trackers), [trackers]);
    const tree = useMemo((): ViewNode => {
        const groups = groupJoinRoots(forest.roots).map(
            (g): ViewNode => ({ kind: "group", slug: `@${g.group}`, group: g.group, roots: g.roots, children: g.roots.map(toView) })
        );
        return { kind: "you", slug: "@you", children: groups };
    }, [forest]);
    const layout = useMemo(() => layoutTree([tree]), [tree]);
    const drawn = layout.nodes.filter((p) => p.node.kind === "tracker" && p.node.node.tracker).length;
    const chain = longestChain(forest.roots);

    const focus = hovered && "view" in hovered.target ? hovered.target.view.slug : selectedSlug;
    const lineage = useMemo(() => (focus ? lineageOf(layout, focus) : null), [layout, focus]);

    // The Pathways dataset's entry for a tracker slug, found through its definition.
    const pathwayOf = useMemo(() => {
        const entries = new Map<string, PathwayTracker>();
        for (const t of trackers) {
            const entry = findByName(t.definition?.name);
            if (entry) entries.set(t.slug, entry);
        }
        for (const d of definitions) {
            const entry = findByName(d.name);
            if (entry && !entries.has(d.slug)) entries.set(d.slug, entry);
        }
        return (slug: string) => entries.get(slug);
    }, [trackers, definitions, findByName]);

    // Keyed by the dataset's name for the tracker the invites come from.
    const openingsByName = useMemo(() => {
        const bySource = new Map<string, Openings>();
        for (const r of joinable) {
            if (findByName(r.to)?.is_member) continue;
            const status = routeStatus(r);
            if (status !== "ready" && status !== "manual") continue;
            const entry = bySource.get(r.from) ?? { ready: [], manual: [] };
            const list = status === "ready" ? entry.ready : entry.manual;
            if (!list.includes(r.to)) list.push(r.to);
            bySource.set(r.from, entry);
        }
        return bySource;
    }, [joinable, findByName]);
    const openingsOf = (slug: string) => {
        const name = pathwayOf(slug)?.name;
        return name ? openingsByName.get(name) : undefined;
    };
    const canApply = new Set([...openingsByName.values()].flatMap((o) => o.ready)).size;

    // The tracker the most others came through, directly or not.
    const busiest = useMemo(() => {
        let best: { name: string; count: number } | null = null;
        const walk = (n: JoinNode<Tracker>) => {
            const count = trackersThrough(n);
            if (count > 0 && (best === null || count > best.count)) best = { name: n.tracker?.name ?? n.slug, count };
            n.children.forEach(walk);
        };
        forest.roots.forEach(walk);
        return best as { name: string; count: number } | null;
    }, [forest]);

    return (
        <SectionCard
            title="Join path"
            badge={<CountBadge count={drawn} noun="tracker" />}
            subtitle="How you got into each tracker. Hover one for details and what it could get you into next."
            actions={
                drawn > 0 && (
                    <div className="flex items-center gap-3 text-2xs font-semibold text-fg-muted">
                        <EdgeKey tone="tone-viz-1" label="Invite" />
                        <EdgeKey tone="tone-viz-6" label="Recruitment" />
                    </div>
                )
            }
        >
            {drawn === 0 ? (
                <div className="rounded-2xl border border-dashed border-line p-8 text-center space-y-1">
                    <h3 className="text-sm font-bold text-fg">No join history yet</h3>
                    <p className="text-xs text-fg-muted leading-relaxed max-w-md mx-auto">
                        Set how you joined each tracker (an invite from another tracker, an interview…) and they'll be drawn here
                        as a tree from one to the next.
                    </p>
                </div>
            ) : (
                <>
                    <dl className="flex flex-wrap gap-x-8 gap-y-2">
                        <Stat label="Longest chain" value={`${chain} ${chain === 1 ? "tracker" : "trackers"}`} />
                        {busiest && <Stat label="Most came through" value={`${busiest.name} (${busiest.count})`} />}
                        {canApply > 0 && <Stat label="Could apply to now" value={`${canApply} ${canApply === 1 ? "tracker" : "trackers"}`} />}
                    </dl>
                    <JoinTree layout={layout} lineage={lineage} onHover={(view) => hover({ view })} onLeave={unhover} />
                </>
            )}

            {forest.unknown.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-line-subtle">
                    <span className="text-2xs font-bold text-fg-subtle uppercase tracking-wider mr-2">Not set</span>
                    {forest.unknown.map((t) => (
                        <Link
                            key={t.slug}
                            to={editJoinPath(t.slug)}
                            aria-label={`Set how you joined ${t.name}`}
                            onMouseEnter={hover({ unset: t })}
                            onMouseLeave={unhover}
                            onFocus={hover({ unset: t })}
                            onBlur={unhover}
                            className="rounded-xl p-0.5 border border-dashed border-line-emphasis opacity-70 hover:opacity-100 hover:border-accent-line focus:outline-none focus-visible:ring-2 focus-visible:ring-focus transition"
                        >
                            <TrackerAvatar slug={t.slug} label={t.definition?.abbr} name={t.name} size="sm" variant="blue" />
                        </Link>
                    ))}
                </div>
            )}

            {hovered && (
                <HoverCard rect={hovered.rect} onClose={unhover}>
                    {"unset" in hovered.target ? (
                        <UnsetDetails
                            tracker={hovered.target.unset}
                            pathway={pathwayOf(hovered.target.unset.slug)}
                            openings={openingsOf(hovered.target.unset.slug)}
                        />
                    ) : (
                        <NodeDetails view={hovered.target.view} drawn={drawn} chain={chain} pathwayOf={pathwayOf} openingsOf={openingsOf} />
                    )}
                </HoverCard>
            )}
        </SectionCard>
    );
}

function EdgeKey({ tone, label }: { tone: string; label: string }) {
    return (
        <span className={`inline-flex items-center gap-1.5 ${tone}`}>
            <span className="w-4 h-0.5 rounded-full bg-tone" aria-hidden />
            {label}
        </span>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-2xs font-bold text-fg-subtle uppercase tracking-wider">{label}</dt>
            <dd className="text-sm font-semibold text-fg">{value}</dd>
        </div>
    );
}

function JoinTree({
    layout,
    lineage,
    onHover,
    onLeave,
}: {
    layout: TreeLayout<ViewNode>;
    lineage: Set<string> | null;
    onHover: (view: ViewNode) => HoverHandler;
    onLeave: () => void;
}) {
    const width = layout.slots * SLOT;
    const height = (layout.depth - 1) * LEVEL + NODE;
    const bySlug = new Map(layout.nodes.map((p) => [p.node.slug, p]));
    const cx = (p: PlacedNode<ViewNode>) => p.slot * SLOT + SLOT / 2;
    const top = (p: PlacedNode<ViewNode>) => p.depth * LEVEL;
    const size = (p: PlacedNode<ViewNode>) => (p.node.kind === "you" ? YOU_NODE : p.node.kind === "group" ? GROUP_NODE : NODE);
    const bottom = (p: PlacedNode<ViewNode>) => top(p) + size(p) + (p.node.kind === "group" ? GROUP_LABEL : 0);
    const dim = (slug: string) => lineage !== null && lineage.size > 0 && !lineage.has(slug);
    // The line into a tracker takes the colour of how it was joined: its own
    // invite or recruitment, or for the first tracker of a tree, its group's.
    const toneOf = (child: PlacedNode<ViewNode>, parent: PlacedNode<ViewNode>) => {
        if (child.node.kind !== "tracker") return undefined;
        if (child.node.node.via) return TONE[child.node.node.via];
        return parent.node.kind === "group" ? TONE[parent.node.group] : undefined;
    };

    return (
        <div className="overflow-x-auto -mx-1 px-1 py-1">
            <div className="relative mx-auto" style={{ width, height }}>
                <svg className="absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
                    {layout.nodes.map((child) => {
                        const parent = child.parent === null ? undefined : bySlug.get(child.parent);
                        if (!parent) return null;
                        const x1 = cx(parent);
                        const y1 = bottom(parent) + 2;
                        const x2 = cx(child);
                        const y2 = top(child) - 2;
                        const mid = (y1 + y2) / 2;
                        const tone = toneOf(child, parent);
                        return (
                            <path
                                key={child.node.slug}
                                d={`M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`}
                                fill="none"
                                strokeWidth={2}
                                strokeLinecap="round"
                                className={`transition-opacity duration-200 ${tone ? `${tone} stroke-tone` : "stroke-line-strong"} ${
                                    dim(child.node.slug) ? "opacity-15" : "opacity-80"
                                }`}
                            />
                        );
                    })}
                </svg>
                {layout.nodes.map((p) => (
                    <div
                        key={p.node.slug}
                        className={`absolute flex flex-col items-center transition-opacity duration-200 ${dim(p.node.slug) ? "opacity-30" : ""}`}
                        style={{ left: cx(p) - SLOT / 2, top: top(p), width: SLOT }}
                    >
                        <TreeNode view={p.node} size={size(p)} onHover={onHover(p.node)} onLeave={onLeave} />
                    </div>
                ))}
            </div>
        </div>
    );
}

function TreeNode({ view, size, onHover, onLeave }: { view: ViewNode; size: number; onHover: HoverHandler; onLeave: () => void }) {
    const { definitions } = useDefinitions();
    const hoverProps = { onMouseEnter: onHover, onMouseLeave: onLeave, onFocus: onHover, onBlur: onLeave };
    const ring = "focus:outline-none focus-visible:ring-2 focus-visible:ring-focus";

    if (view.kind === "you") {
        return (
            <span
                tabIndex={0}
                {...hoverProps}
                className={`rounded-full bg-inverse text-on-inverse text-2xs font-bold flex items-center justify-center shadow-xs ${ring}`}
                style={{ width: size, height: size }}
            >
                You
            </span>
        );
    }

    if (view.kind === "group") {
        const tone = TONE[view.group];
        const unrecorded = view.group === "unrecorded";
        const label = view.group === "unrecorded" ? "Not set" : joinMethodLabel(view.group);
        const look = tone
            ? `${tone} bg-tone-soft border-tone-line text-tone-fg`
            : unrecorded
              ? "bg-surface border-dashed border-line-emphasis text-fg-subtle"
              : "bg-surface border-line-strong text-fg-muted";
        return (
            <>
                <span
                    tabIndex={0}
                    aria-label={`${label}: ${view.roots.length} ${view.roots.length === 1 ? "tracker" : "trackers"}`}
                    {...hoverProps}
                    className={`rounded-full flex items-center justify-center border ${look} ${ring}`}
                    style={{ width: size, height: size }}
                >
                    {view.group === "unrecorded" ? (
                        <span className="text-xs font-bold">?</span>
                    ) : (
                        <JoinMethodIcon method={view.group} className="w-4 h-4" />
                    )}
                </span>
                <span className="mt-1 text-2xs font-semibold text-fg-muted whitespace-nowrap">{label}</span>
            </>
        );
    }

    const t = view.node.tracker;
    if (!t) {
        const def = definitions.find((d) => d.slug === view.slug);
        return (
            <span
                tabIndex={0}
                aria-label={`${def?.name ?? view.slug}, not tracked`}
                {...hoverProps}
                className={`rounded-xl p-0.5 border border-dashed border-line-emphasis opacity-70 ${ring}`}
            >
                <TrackerAvatar slug={def ? view.slug : undefined} label={def?.abbr} name={def?.name ?? view.slug} size="sm" variant="blue" />
            </span>
        );
    }
    return (
        <Link
            to={trackerPath(t)}
            aria-label={t.name}
            {...hoverProps}
            className={`block rounded-xl transition-transform duration-150 hover:scale-110 ${ring}`}
            style={{ width: size, height: size }}
        >
            <TrackerAvatar slug={t.slug} label={t.definition?.abbr} name={t.name} size="md" variant="blue" />
        </Link>
    );
}

// A small card by the hovered node: below it, or above when there's no room.
// Portalled to <body> so the card around the tree can't clip it. Not
// interactive: it goes as soon as the pointer or focus leaves the node.
function HoverCard({ rect, onClose, children }: { rect: DOMRect; onClose: () => void; children: ReactNode }) {
    useEffect(() => {
        window.addEventListener("scroll", onClose, true);
        window.addEventListener("resize", onClose);
        return () => {
            window.removeEventListener("scroll", onClose, true);
            window.removeEventListener("resize", onClose);
        };
    }, [onClose]);
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - HOVER_W / 2, window.innerWidth - HOVER_W - 8));
    const below = rect.bottom + 280 < window.innerHeight;
    return createPortal(
        <motion.div
            role="tooltip"
            initial={{ opacity: 0, y: below ? -4 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            style={{
                position: "fixed",
                left,
                width: HOVER_W,
                ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
            }}
            className="z-[60] pointer-events-none rounded-xl bg-surface border border-line shadow-xl p-3 text-xs"
        >
            {children}
        </motion.div>,
        document.body
    );
}

function Heading({ avatar, title, subtitle }: { avatar?: ReactNode; title: string; subtitle?: string }) {
    return (
        <div className="flex items-center gap-2 pb-1">
            {avatar}
            <div className="min-w-0">
                <div className="text-sm font-bold text-fg truncate">{title}</div>
                {subtitle && <div className="text-fg-muted">{subtitle}</div>}
            </div>
        </div>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex gap-3">
            <dt className="w-20 shrink-0 text-fg-subtle">{label}</dt>
            <dd className="min-w-0 text-fg-secondary">{children}</dd>
        </div>
    );
}

function Footer({ children }: { children: ReactNode }) {
    return <div className="mt-1 pt-1.5 border-t border-line-subtle text-2xs text-fg-subtle">{children}</div>;
}

// "A, B and 3 more".
function listNames(names: string[], max = 3): string {
    const shown = names.slice(0, max);
    const rest = names.length - shown.length;
    if (rest > 0) return `${shown.join(", ")} and ${rest} more`;
    if (shown.length <= 1) return shown.join("");
    return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

const plural = (n: number, noun: string) => `${n} ${n === 1 ? noun : `${noun}s`}`;

// What Pathways says a tracker leads to. Its text is third-party, shown as plain text.
function PathwayRows({ pathway, openings }: { pathway?: PathwayTracker; openings?: Openings }) {
    return (
        <>
            {pathway && (
                <Row label="Recruits to">
                    {pathway.num_routes_out === 0 ? "No trackers" : plural(pathway.num_routes_out, "tracker")}
                    {pathway.is_member && (pathway.has_invite_forums ? " · you can see its invite forums" : " · no invite forum access yet")}
                </Row>
            )}
            {openings && openings.ready.length > 0 && (
                <Row label="Apply now">
                    <span className="text-success-fg font-semibold">{listNames(openings.ready)}</span>
                </Row>
            )}
            {openings && openings.manual.length > 0 && <Row label="Nearly">{listNames(openings.manual)}, after manual checks</Row>}
        </>
    );
}

function NodeDetails({
    view,
    drawn,
    chain,
    pathwayOf,
    openingsOf,
}: {
    view: ViewNode;
    drawn: number;
    chain: number;
    pathwayOf: (slug: string) => PathwayTracker | undefined;
    openingsOf: (slug: string) => Openings | undefined;
}) {
    const nameOf = useJoinSourceName();
    const { definitions } = useDefinitions();

    if (view.kind === "you") {
        return (
            <dl className="space-y-1.5">
                <Heading title="Your join path" />
                <Row label="Trackers">{drawn}</Row>
                <Row label="Longest">{plural(chain, "tracker")} in one chain</Row>
            </dl>
        );
    }

    if (view.kind === "group") {
        const through = view.roots.reduce((n, r) => n + trackersThrough(r), 0);
        const unrecorded = view.group === "unrecorded";
        return (
            <dl className="space-y-1.5">
                <Heading
                    title={view.group === "unrecorded" ? "Not set" : joinMethodLabel(view.group)}
                    subtitle={
                        unrecorded
                            ? "Trackers others came through, with no join of their own recorded"
                            : JOIN_METHODS.find((m) => m.value === view.group)?.title
                    }
                />
                <Row label="Joined">{listNames(view.roots.map((r) => r.tracker?.name ?? nameOf(r.slug)))}</Row>
                {through > 0 && <Row label="Led to">{plural(through, "more tracker")} through them</Row>}
            </dl>
        );
    }

    const node = view.node;
    const t = node.tracker;
    const direct = node.children.filter((c) => c.tracker).length;
    const all = trackersThrough(node);
    const ledTo = all > 0 && (
        <Row label="Led to">
            {plural(all, "tracker")}
            {all > direct ? ` (${direct} directly)` : ""}
        </Row>
    );

    if (!t) {
        const def = definitions.find((d) => d.slug === view.slug);
        const name = def?.name ?? view.slug;
        return (
            <dl className="space-y-1.5">
                <Heading
                    avatar={<TrackerAvatar slug={def ? view.slug : undefined} label={def?.abbr} name={name} size="xs" variant="blue" />}
                    title={name}
                    subtitle="Not one of your trackers"
                />
                {ledTo}
                <PathwayRows pathway={pathwayOf(view.slug)} />
            </dl>
        );
    }

    return (
        <dl className="space-y-1.5">
            <Heading
                avatar={<TrackerAvatar slug={t.slug} label={t.definition?.abbr} name={t.name} size="xs" variant="blue" />}
                title={t.name}
                subtitle={t.last_group_event?.to_group}
            />
            <Row label="Joined">{t.join_date ? `${formatDate(t.join_date)} · ${formatRelativeTime(t.join_date)}` : "No date"}</Row>
            <Row label="How">{joinSummary(t.join, nameOf) ?? "Not set"}</Row>
            {t.join.note && t.join.method !== "other" && <Row label="Note">{t.join.note}</Row>}
            {ledTo}
            <PathwayRows pathway={pathwayOf(t.slug)} openings={openingsOf(t.slug)} />
            <Footer>Click to open</Footer>
        </dl>
    );
}

function UnsetDetails({ tracker, pathway, openings }: { tracker: Tracker; pathway?: PathwayTracker; openings?: Openings }) {
    return (
        <dl className="space-y-1.5">
            <Heading
                avatar={<TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="xs" variant="blue" />}
                title={tracker.name}
                subtitle="How you joined isn't set"
            />
            {tracker.join_date && <Row label="Joined">{formatDate(tracker.join_date)}</Row>}
            <PathwayRows pathway={pathway} openings={openings} />
            <Footer>Click to set it</Footer>
        </dl>
    );
}
