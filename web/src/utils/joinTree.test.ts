import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildJoinForest, groupJoinRoots, layoutTree, lineageOf, longestChain, trackersThrough, type JoinNode, type JoinTreeTracker } from "./joinTree.ts";
import type { JoinMethod } from "../types/tracker.ts";

function tracker(slug: string, method: JoinMethod | null, from: string | null = null, joined?: string): JoinTreeTracker {
    return { slug, name: slug.toUpperCase(), join_date: joined ? new Date(joined) : null, join: { method, from, note: null } };
}

// The forest as nested arrays of slugs, e.g. ["a", ["b", "c"]], for easy comparison.
type Shape = string | [string, Shape[]];
const shape = (n: JoinNode): Shape => (n.children.length ? [n.slug, n.children.map(shape)] : n.slug);
const shapes = (roots: JoinNode[]) => roots.map(shape);

describe("buildJoinForest", () => {
    it("hangs each tracker under the one it came through", () => {
        const { roots } = buildJoinForest([
            tracker("red", "interview", null, "2020-01-01"),
            tracker("blu", "invite", "red", "2021-01-01"),
            tracker("lst", "recruitment", "blu", "2022-01-01"),
        ]);
        assert.deepEqual(shapes(roots), [["red", [["blu", ["lst"]]]]]);
        assert.equal(roots[0].via, null);
        assert.equal(roots[0].children[0].via, "invite");
        assert.equal(roots[0].children[0].children[0].via, "recruitment");
    });

    it("makes a root of every tracker joined without a source", () => {
        const { roots } = buildJoinForest([
            tracker("a", "interview", null, "2020-01-01"),
            tracker("b", "open_signup", null, "2019-01-01"),
            tracker("c", "invite", null, "2021-01-01"),
            tracker("d", "other", null, "2022-01-01"),
        ]);
        assert.deepEqual(shapes(roots), ["b", "a", "c", "d"]);
    });

    it("draws a source that isn't tracked as a root without a tracker", () => {
        const { roots } = buildJoinForest([tracker("a", "invite", "gone", "2021-01-01"), tracker("b", "invite", "gone", "2020-01-01")]);
        assert.deepEqual(shapes(roots), [["gone", ["b", "a"]]]);
        assert.equal(roots[0].tracker, null);
    });

    it("lists trackers with no method as unknown, and draws them only when others came through them", () => {
        const { roots, unknown } = buildJoinForest([
            tracker("parent", null),
            tracker("child", "invite", "parent"),
            tracker("loner", null),
        ]);
        assert.deepEqual(shapes(roots), [["parent", ["child"]]]);
        assert.deepEqual(
            unknown.map((t) => t.slug),
            ["parent", "loner"]
        );
    });

    it("ignores a source on a method that can't have one, and a tracker named as its own source", () => {
        const { roots } = buildJoinForest([tracker("a", "interview", "b"), tracker("b", "invite", "b")]);
        assert.deepEqual(shapes(roots), ["a", "b"]);
    });

    it("sorts children and roots by join date, undated last by name", () => {
        const { roots } = buildJoinForest([
            tracker("root", "interview", null, "2019-01-01"),
            tracker("zeta", "invite", "root"),
            tracker("late", "invite", "root", "2023-01-01"),
            tracker("alpha", "invite", "root"),
            tracker("early", "invite", "root", "2020-01-01"),
        ]);
        assert.deepEqual(shapes(roots), [["root", ["early", "late", "alpha", "zeta"]]]);
    });

    it("breaks a loop rather than leaving its trackers out", () => {
        const { roots } = buildJoinForest([tracker("x", "invite", "y"), tracker("y", "invite", "x")]);
        assert.equal(roots.length, 1);
        assert.deepEqual(shapes(roots), [["x", ["y"]]]);
    });
});

describe("groupJoinRoots", () => {
    it("sorts trees under how their first tracker was joined, in the offered order", () => {
        const { roots } = buildJoinForest([
            tracker("int", "interview", null, "2019-01-01"),
            tracker("rec", "recruitment", null, "2020-01-01"),
            tracker("inv", "invite", null, "2021-01-01"),
            tracker("int2", "interview", null, "2022-01-01"),
        ]);
        assert.deepEqual(
            groupJoinRoots(roots).map((g) => [g.group, g.roots.map((r) => r.slug)]),
            [
                ["recruitment", ["rec"]],
                ["interview", ["int", "int2"]],
                ["invite", ["inv"]],
            ]
        );
    });

    it("puts untracked sources and trackers with no method last, as unrecorded", () => {
        const { roots } = buildJoinForest([
            tracker("a", "invite", "gone"),
            tracker("parent", null),
            tracker("child", "invite", "parent"),
            tracker("s", "open_signup"),
        ]);
        assert.deepEqual(
            groupJoinRoots(roots).map((g) => [g.group, g.roots.map((r) => r.slug).sort()]),
            [
                ["open_signup", ["s"]],
                ["unrecorded", ["gone", "parent"]],
            ]
        );
    });
});

describe("trackersThrough and longestChain", () => {
    const { roots } = buildJoinForest([
        tracker("r", "interview"),
        tracker("a", "invite", "r"),
        tracker("a1", "invite", "a"),
        tracker("b", "invite", "r"),
        tracker("g1", "invite", "gone"),
    ]);
    const r = roots.find((n) => n.slug === "r")!;
    const gone = roots.find((n) => n.slug === "gone")!;

    it("counts every tracker below, however far down", () => {
        assert.equal(trackersThrough(r), 3);
        assert.equal(trackersThrough(r.children[0]), 1);
        assert.equal(trackersThrough(gone), 1);
    });

    it("measures the longest chain in trackers, not counting untracked sources", () => {
        assert.equal(longestChain(roots), 3);
        assert.equal(longestChain([gone]), 1);
        assert.equal(longestChain([]), 0);
    });
});

describe("layoutTree", () => {
    it("puts depth going down and centres parents over their children", () => {
        const { roots } = buildJoinForest([
            tracker("r", "interview", null, "2019-01-01"),
            tracker("a", "invite", "r", "2020-01-01"),
            tracker("b", "invite", "r", "2021-01-01"),
            tracker("b1", "invite", "b", "2022-01-01"),
            tracker("s", "open_signup", null, "2023-01-01"),
        ]);
        const layout = layoutTree(roots);
        const at = Object.fromEntries(layout.nodes.map((p) => [p.node.slug, [p.depth, p.slot]]));
        assert.deepEqual(at, { r: [0, 0.5], a: [1, 0], b: [1, 1], b1: [2, 1], s: [0, 2] });
        assert.equal(layout.depth, 3);
        assert.equal(layout.slots, 3);
    });

    it("is empty for no trees", () => {
        assert.deepEqual(layoutTree([]), { nodes: [], depth: 0, slots: 0 });
    });
});

describe("lineageOf", () => {
    const { roots } = buildJoinForest([
        tracker("r", "interview"),
        tracker("a", "invite", "r"),
        tracker("a1", "invite", "a"),
        tracker("b", "invite", "r"),
        tracker("s", "open_signup"),
    ]);
    const layout = layoutTree(roots);

    it("covers what a tracker came through and what came through it", () => {
        assert.deepEqual([...lineageOf(layout, "a")].sort(), ["a", "a1", "r"]);
    });

    it("is just the tracker when it stands alone", () => {
        assert.deepEqual([...lineageOf(layout, "s")], ["s"]);
    });

    it("is empty for a tracker that isn't drawn", () => {
        assert.equal(lineageOf(layout, "missing").size, 0);
    });
});
