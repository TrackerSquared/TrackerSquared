import type { JoinMethod, TrackerJoin } from "../types/tracker.ts";
import { JOIN_METHODS, takesSource } from "./join.ts";

// What the join tree needs of a tracker.
export interface JoinTreeTracker {
    slug: string;
    name: string;
    join_date: Date | null;
    join: TrackerJoin;
}

export interface JoinNode<T extends JoinTreeTracker = JoinTreeTracker> {
    slug: string;
    // Null for a source that isn't one of your trackers (e.g. one that has closed).
    tracker: T | null;
    // How this node was joined from its parent; null for a root.
    via: JoinMethod | null;
    children: JoinNode<T>[];
}

export interface JoinForest<T extends JoinTreeTracker = JoinTreeTracker> {
    roots: JoinNode<T>[];
    // Trackers with no join method set, for asking the user to fill it in.
    unknown: T[];
}

function parentOf(t: JoinTreeTracker): string | null {
    const { method, from } = t.join ?? {};
    return method && takesSource(method) && from && from !== t.slug ? from : null;
}

// Earliest first; trackers without a join date after the rest, by name.
function byJoinDate(a: JoinNode, b: JoinNode): number {
    const at = earliest(a);
    const bt = earliest(b);
    if (at !== bt) return at - bt;
    return label(a).localeCompare(label(b), undefined, { sensitivity: "base" });
}

// A node's date, or for a source you don't track, its earliest child's.
function earliest(node: JoinNode): number {
    const own = node.tracker?.join_date?.getTime();
    if (own !== undefined && !Number.isNaN(own)) return own;
    return node.children.reduce((min, c) => Math.min(min, earliest(c)), Number.POSITIVE_INFINITY);
}

function label(node: JoinNode): string {
    return node.tracker?.name ?? node.slug;
}

// Builds the join history as trees. A tracker hangs under the tracker its
// invite or recruitment came through. Roots are trackers joined some other way
// (or with no source recorded), trackers whose method isn't set but that others
// came through, and sources you don't track. Trackers with no method and no
// children aren't drawn; they're listed in `unknown`.
export function buildJoinForest<T extends JoinTreeTracker>(trackers: readonly T[]): JoinForest<T> {
    const bySlug = new Map(trackers.map((t) => [t.slug, t]));
    const childrenOf = new Map<string, T[]>();
    for (const t of trackers) {
        if (!t.join?.method) continue;
        const parent = parentOf(t);
        if (parent === null) continue;
        childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), t]);
    }

    const visited = new Set<string>();
    const grow = (slug: string, tracker: T | null, via: JoinMethod | null): JoinNode<T> => {
        visited.add(slug);
        const children = (childrenOf.get(slug) ?? [])
            .filter((c) => !visited.has(c.slug))
            .map((c) => grow(c.slug, c, c.join.method));
        children.sort(byJoinDate);
        return { slug, tracker, via, children };
    };

    const roots: JoinNode<T>[] = [];
    for (const t of trackers) {
        const isRoot = t.join?.method ? parentOf(t) === null : childrenOf.has(t.slug);
        if (isRoot) roots.push(grow(t.slug, t, null));
    }
    for (const slug of childrenOf.keys()) {
        if (!bySlug.has(slug)) roots.push(grow(slug, null, null));
    }
    // The server refuses loops, but if one got in anyway, break it rather than
    // leave its trackers out.
    for (const t of trackers) {
        if (t.join?.method && !visited.has(t.slug)) roots.push(grow(t.slug, t, null));
    }
    roots.sort(byJoinDate);

    return { roots, unknown: trackers.filter((t) => !t.join?.method) };
}

// The trees under one way of joining: trackers got by interview, by an invite
// with no source recorded, and so on. "unrecorded" holds trees whose first
// tracker has no method (or isn't tracked) but that others came through.
export type JoinGroup = JoinMethod | "unrecorded";

export interface JoinGroupTrees<T extends JoinTreeTracker = JoinTreeTracker> {
    group: JoinGroup;
    roots: JoinNode<T>[];
}

// Sorts the forest's roots under their way of joining, in the order the methods
// are offered, then "unrecorded". Empty groups are left out.
export function groupJoinRoots<T extends JoinTreeTracker>(roots: readonly JoinNode<T>[]): JoinGroupTrees<T>[] {
    const order: JoinGroup[] = [...JOIN_METHODS.map((m) => m.value), "unrecorded"];
    const groupOf = (root: JoinNode<T>): JoinGroup => root.tracker?.join?.method ?? "unrecorded";
    return order.map((group) => ({ group, roots: roots.filter((r) => groupOf(r) === group) })).filter((g) => g.roots.length > 0);
}

// How many of your trackers came, directly or not, through this one.
export function trackersThrough(node: JoinNode): number {
    return node.children.reduce((n, c) => n + (c.tracker ? 1 : 0) + trackersThrough(c), 0);
}

// The most trackers in one chain, e.g. 3 for RED → OPS → ANT.
export function longestChain(roots: readonly JoinNode[]): number {
    const depth = (n: JoinNode): number => (n.tracker ? 1 : 0) + Math.max(0, ...n.children.map(depth));
    return Math.max(0, ...roots.map(depth));
}

// Anything that can be laid out as a tree.
export interface TreeNode<N> {
    slug: string;
    children: readonly N[];
}

export interface PlacedNode<N> {
    node: N;
    parent: string | null;
    // How far down the node is, and where along: one slot per leaf, each parent
    // centred over its children, so a parent can fall between whole slots.
    depth: number;
    slot: number;
}

export interface TreeLayout<N> {
    nodes: PlacedNode<N>[];
    depth: number;
    slots: number;
}

// Places each node top-down: depth going down, one slot per leaf across, each
// parent centred over its children.
export function layoutTree<N extends TreeNode<N>>(roots: readonly N[]): TreeLayout<N> {
    const nodes: PlacedNode<N>[] = [];
    let nextSlot = 0;
    let maxDepth = 0;
    const place = (node: N, parent: string | null, depth: number): number => {
        maxDepth = Math.max(maxDepth, depth + 1);
        const placed: PlacedNode<N> = { node, parent, depth, slot: 0 };
        nodes.push(placed);
        if (node.children.length === 0) {
            placed.slot = nextSlot++;
        } else {
            const slots = node.children.map((c) => place(c, node.slug, depth + 1));
            placed.slot = (slots[0] + slots[slots.length - 1]) / 2;
        }
        return placed.slot;
    };
    for (const root of roots) place(root, null, 0);
    return { nodes, depth: maxDepth, slots: nextSlot };
}

// The slugs related to `slug`: everything above it and everything below it,
// itself included. Empty if it isn't in the layout.
export function lineageOf<N extends TreeNode<N>>(layout: TreeLayout<N>, slug: string): Set<string> {
    const placed = layout.nodes.find((p) => p.node.slug === slug);
    if (!placed) return new Set();
    const lineage = new Set<string>();
    const down = (node: N) => {
        lineage.add(node.slug);
        node.children.forEach(down);
    };
    down(placed.node);
    const parents = new Map(layout.nodes.map((p) => [p.node.slug, p.parent]));
    for (let up = placed.parent; up !== null && !lineage.has(up); up = parents.get(up) ?? null) {
        lineage.add(up);
    }
    return lineage;
}
