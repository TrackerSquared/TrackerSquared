import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_LAYOUT, WIDGET_IDS, WIDGET_SPECS, allowedSizes, reconcileLayout } from "./layout.ts";

describe("default layout", () => {
  it("places every widget exactly once", () => {
    assert.deepEqual([...DEFAULT_LAYOUT.map((p) => p.id)].sort(), [...WIDGET_IDS].sort());
  });

  it("uses sizes each widget can take", () => {
    for (const p of DEFAULT_LAYOUT) {
      assert.ok(allowedSizes(p.id).includes(p.size), `${p.id} at ${p.size}`);
      assert.ok(allowedSizes(p.id).includes(WIDGET_SPECS[p.id].defaultSize), `${p.id} default size`);
    }
  });
});

describe("reconcileLayout", () => {
  it("gives the default layout when nothing usable is stored", () => {
    for (const stored of [undefined, null, "grid", 42, { id: "summary" }]) {
      assert.deepEqual(reconcileLayout(stored), DEFAULT_LAYOUT);
    }
  });

  it("returns a copy, so editing it leaves the default alone", () => {
    const layout = reconcileLayout(undefined);
    layout[0].hidden = true;
    assert.equal(DEFAULT_LAYOUT[0].hidden, false);
  });

  it("keeps a valid stored layout as it is", () => {
    // Every widget, in reverse order, at its smallest size, all hidden.
    const stored = [...WIDGET_IDS].reverse().map((id) => ({ id, size: allowedSizes(id)[0], hidden: true }));
    assert.deepEqual(reconcileLayout(stored), stored);
  });

  it("drops unknown widgets, repeats and junk entries", () => {
    const stored = [
      null,
      "summary",
      { id: "pathways", size: "m", hidden: false },
      { id: "summary", size: "m", hidden: false },
      { id: "summary", size: "full", hidden: true },
      { id: "trackerRail", size: "full", hidden: false },
    ];
    assert.deepEqual(reconcileLayout(stored).slice(0, 2), [
      { id: "summary", size: "m", hidden: false },
      { id: "trackerRail", size: "full", hidden: false },
    ]);
    assert.equal(reconcileLayout(stored).length, WIDGET_IDS.length);
  });

  it("swaps a size the widget can't take for its default", () => {
    const stored = [
      { id: "trackerRail", size: "s", hidden: false },
      { id: "summary", size: "huge", hidden: false },
    ];
    assert.deepEqual(reconcileLayout(stored).slice(0, 2), [
      { id: "trackerRail", size: WIDGET_SPECS.trackerRail.defaultSize, hidden: false },
      { id: "summary", size: WIDGET_SPECS.summary.defaultSize, hidden: false },
    ]);
  });

  it("only hides a widget when hidden is true", () => {
    const stored = [
      { id: "summary", size: "full", hidden: "yes" },
      { id: "trackerRail", size: "full" },
    ];
    assert.ok(reconcileLayout(stored).every((p) => p.hidden === false));
  });

  it("adds widgets missing from the stored layout at the end", () => {
    const layout = reconcileLayout([{ id: "summary", size: "m", hidden: false }]);
    assert.deepEqual(layout[0], { id: "summary", size: "m", hidden: false });
    assert.deepEqual(
      layout.slice(1).map((p) => p.id),
      DEFAULT_LAYOUT.map((p) => p.id).filter((id) => id !== "summary")
    );
  });
});
