import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_LAYOUT,
  GRID_COLS,
  WIDGET_IDS,
  WIDGET_SPECS,
  applyGridChange,
  hideWidget,
  setWidgetOptions,
  reconcileLayout,
  showWidget,
  stackOrder,
  tileHeightPx,
  type DashboardLayout,
} from "./layout.ts";

const ids = (l: { id: string }[]) => l.map((p) => p.id);

describe("default layout", () => {
  it("places every widget exactly once", () => {
    assert.deepEqual([...ids(DEFAULT_LAYOUT)].sort(), [...WIDGET_IDS].sort());
  });

  it("keeps every widget within its limits and the grid", () => {
    for (const p of DEFAULT_LAYOUT) {
      const { min, max } = WIDGET_SPECS[p.id];
      assert.ok(p.w >= min.w && p.w <= max.w && p.h >= min.h && p.h <= max.h, `${p.id} size`);
      assert.ok(p.x >= 0 && p.x + p.w <= GRID_COLS, `${p.id} position`);
    }
  });

  it("has no overlapping tiles", () => {
    const cells = new Set<string>();
    for (const p of DEFAULT_LAYOUT) {
      for (let x = p.x; x < p.x + p.w; x++) {
        for (let y = p.y; y < p.y + p.h; y++) {
          const key = `${x},${y}`;
          assert.ok(!cells.has(key), `${p.id} overlaps at ${key}`);
          cells.add(key);
        }
      }
    }
  });

  it("gives every widget a default size within its own limits", () => {
    for (const id of WIDGET_IDS) {
      const { min, max, default: def } = WIDGET_SPECS[id];
      assert.ok(def.w >= min.w && def.w <= max.w && def.h >= min.h && def.h <= max.h, id);
    }
  });
});

describe("reconcileLayout", () => {
  it("gives the default layout when nothing usable is stored", () => {
    for (const stored of [undefined, null, "grid", 42, { id: "summary" }]) {
      assert.deepEqual(reconcileLayout(stored), DEFAULT_LAYOUT);
    }
  });

  it("gives the default layout for one saved before positions existed", () => {
    const old = [
      { id: "summary", size: "m", hidden: false },
      { id: "trackerRail", size: "full", hidden: true },
    ];
    assert.deepEqual(reconcileLayout(old), DEFAULT_LAYOUT);
  });

  it("returns a copy, so editing it leaves the default alone", () => {
    const layout = reconcileLayout(undefined);
    layout[0].hidden = true;
    assert.equal(DEFAULT_LAYOUT[0].hidden, false);
  });

  it("keeps a valid stored layout as it is", () => {
    const stored = WIDGET_IDS.map((id, i) => ({ id, x: 0, y: i * 3, ...WIDGET_SPECS[id].min, hidden: i % 2 === 0 }));
    assert.deepEqual(reconcileLayout(stored), stored);
  });

  it("drops unknown widgets, repeats and entries without grid numbers", () => {
    const stored = [
      null,
      "summary",
      { id: "pathways", x: 0, y: 0, w: 4, h: 4 },
      { id: "summary", x: 0, y: 0, w: 4, h: 4, hidden: false },
      { id: "summary", x: 4, y: 0, w: 4, h: 4, hidden: true },
      { id: "movers", x: "0", y: 0, w: 4, h: 4 },
      { id: "targets", x: 0, y: 0, w: Number.NaN, h: 4 },
    ];
    const layout = reconcileLayout(stored);
    assert.deepEqual(layout[0], { id: "summary", x: 0, y: 0, w: 4, h: 4, hidden: false });
    assert.equal(layout.length, WIDGET_IDS.length);
    // The broken entries come back at their default size instead.
    const movers = layout.find((p) => p.id === "movers")!;
    assert.deepEqual({ w: movers.w, h: movers.h }, WIDGET_SPECS.movers.default);
  });

  it("keeps sizes within the widget's limits and tiles within the grid", () => {
    const layout = reconcileLayout([
      { id: "summary", x: 11, y: -3, w: 99, h: 1, hidden: false },
      { id: "trackerRail", x: 10, y: 2.6, w: 4, h: 3, hidden: false },
    ]);
    const { max, min } = WIDGET_SPECS.summary;
    assert.deepEqual(layout[0], { id: "summary", x: 0, y: 0, w: max.w, h: min.h, hidden: false });
    assert.deepEqual(layout[1], { id: "trackerRail", x: 8, y: 3, w: 4, h: 3, hidden: false });
  });

  it("keeps a widget's options when they're an object, and drops anything else", () => {
    const layout = reconcileLayout([
      { id: "summary", x: 0, y: 0, w: 4, h: 4, options: { metrics: ["ratio"] } },
      { id: "trackerRail", x: 0, y: 4, w: 4, h: 4, options: ["nope"] },
      { id: "movers", x: 0, y: 8, w: 4, h: 4, options: "nope" },
    ]);
    assert.deepEqual(layout[0].options, { metrics: ["ratio"] });
    assert.equal("options" in layout[1], false);
    assert.equal("options" in layout[2], false);
  });

  it("only hides a widget when hidden is true", () => {
    const layout = reconcileLayout([{ id: "summary", x: 0, y: 0, w: 4, h: 4, hidden: "yes" }]);
    assert.equal(layout[0].hidden, false);
  });

  it("adds missing widgets below everything else at their default size", () => {
    const layout = reconcileLayout([{ id: "summary", x: 0, y: 5, w: 4, h: 4, hidden: false }]);
    const added = layout.slice(1);
    assert.deepEqual(ids(added), WIDGET_IDS.filter((id) => id !== "summary"));
    for (const p of added) {
      assert.ok(p.y >= 9, `${p.id} below the summary`);
      assert.deepEqual({ w: p.w, h: p.h }, WIDGET_SPECS[p.id].default);
    }
  });
});

describe("layout edits", () => {
  const base: DashboardLayout = [
    { id: "trackerRail", x: 0, y: 0, w: 12, h: 2, hidden: false },
    { id: "summary", x: 0, y: 2, w: 6, h: 7, hidden: false },
    { id: "attention", x: 6, y: 2, w: 4, h: 5, hidden: true },
    { id: "targets", x: 6, y: 2, w: 6, h: 7, hidden: false },
  ];

  it("copies moved and resized tiles from the grid", () => {
    const next = applyGridChange(base, [
      { i: "trackerRail", x: 0, y: 7, w: 6, h: 3 },
      { i: "summary", x: 0, y: 0, w: 6, h: 7 },
      { i: "targets", x: 6, y: 0, w: 6, h: 7 },
    ]);
    assert.deepEqual(next[0], { id: "trackerRail", x: 0, y: 7, w: 6, h: 3, hidden: false });
    assert.deepEqual(next[1], { ...base[1], y: 0 });
  });

  it("leaves hidden widgets and widgets the grid didn't report alone", () => {
    const next = applyGridChange(base, [
      { i: "attention", x: 0, y: 0, w: 3, h: 3 },
      { i: "trackerRail", x: 0, y: 1, w: 12, h: 2 },
    ]);
    assert.deepEqual(next[2], base[2]);
    assert.deepEqual(next[3], base[3]);
  });

  it("gives back the same layout when nothing moved", () => {
    const items = base.map((p) => ({ i: p.id, x: p.x, y: p.y, w: p.w, h: p.h }));
    assert.equal(applyGridChange(base, items), base);
  });

  it("sets one widget's options, and keeps them through grid changes", () => {
    const next = setWidgetOptions(base, "summary", { metrics: ["buffer"] });
    assert.deepEqual(next[1].options, { metrics: ["buffer"] });
    assert.equal(next[0].options, undefined);
    const moved = applyGridChange(next, [{ i: "summary", x: 0, y: 0, w: 6, h: 7 }]);
    assert.deepEqual(moved[1].options, { metrics: ["buffer"] });
  });

  it("hides a widget where it is", () => {
    assert.deepEqual(hideWidget(base, "summary")[1], { ...base[1], hidden: true });
  });

  it("shows a hidden widget at the bottom at its last size", () => {
    assert.deepEqual(showWidget(base, "attention")[2], { id: "attention", x: 0, y: 9, w: 4, h: 5, hidden: false });
  });

  it("stacks visible widgets top to bottom, then left to right", () => {
    const layout: DashboardLayout = [
      { id: "targets", x: 6, y: 2, w: 6, h: 7, hidden: false },
      { id: "summary", x: 0, y: 2, w: 6, h: 7, hidden: false },
      { id: "attention", x: 0, y: 0, w: 4, h: 2, hidden: true },
      { id: "trackerRail", x: 0, y: 0, w: 12, h: 2, hidden: false },
    ];
    assert.deepEqual(ids(stackOrder(layout)), ["trackerRail", "summary", "targets"]);
  });

  it("doesn't change the layout it was given", () => {
    const copy = structuredClone(base);
    applyGridChange(base, [{ i: "summary", x: 1, y: 1, w: 3, h: 3 }]);
    hideWidget(base, "summary");
    showWidget(base, "attention");
    stackOrder(base);
    assert.deepEqual(base, copy);
  });
});

describe("tileHeightPx", () => {
  it("counts the gaps between rows", () => {
    assert.equal(tileHeightPx(1), 32);
    assert.equal(tileHeightPx(2), 80);
    assert.equal(tileHeightPx(7), 320);
  });
});
