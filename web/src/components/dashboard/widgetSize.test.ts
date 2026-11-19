import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { atLeast, blocksThatFit, fitList, listCapacity, listRowPx, showsStatCards, statCardCount } from "./widgetSize.ts";

describe("atLeast", () => {
  it("checks only the dimensions given", () => {
    assert.equal(atLeast({ w: 6, h: 4 }, { w: 6 }), true);
    assert.equal(atLeast({ w: 6, h: 4 }, { h: 5 }), false);
    assert.equal(atLeast({ w: 6, h: 4 }, { w: 6, h: 4 }), true);
    assert.equal(atLeast({ w: 5, h: 9 }, { w: 6, h: 4 }), false);
    assert.equal(atLeast({ w: 1, h: 1 }, {}), true);
  });
});

describe("listCapacity", () => {
  it("counts the rows that fit below the chrome", () => {
    // 7 rows tall is 320px; less 50px of header leaves 270px for 54px rows.
    assert.equal(listCapacity(7, 54, 50), 5);
  });

  it("is at least one, even when nothing fits", () => {
    assert.equal(listCapacity(1, 500, 50), 1);
  });
});

describe("blocksThatFit", () => {
  it("allows for the gap between blocks", () => {
    // 320px holds two 152px blocks with a 16px gap, but not two 153px ones.
    assert.equal(blocksThatFit(7, 152), 2);
    assert.equal(blocksThatFit(7, 153), 1);
  });

  it("is at least one", () => {
    assert.equal(blocksThatFit(2, 400), 1);
  });
});

describe("fitList", () => {
  it("lays out every row the tile has, whatever the count", () => {
    assert.deepEqual(fitList(7, 4), { shown: 4, slots: 6 });
    assert.deepEqual(fitList(7, 1), { shown: 1, slots: 6 });
    assert.deepEqual(fitList(7, 6), { shown: 6, slots: 6 });
  });

  it("shows as many as fit when there are more", () => {
    assert.deepEqual(fitList(7, 10), { shown: 6, slots: 6 });
  });

  it("adds one row per row of height", () => {
    assert.deepEqual([3, 4, 5, 6].map((h) => fitList(h, 100).slots), [2, 3, 4, 5]);
  });

  it("still lays out the tile's rows with nothing to show", () => {
    assert.deepEqual(fitList(5, 0), { shown: 0, slots: 4 });
  });

  it("keeps the row height the same however many items there are", () => {
    for (let h = 3; h <= 12; h++) {
      const heights = [0, 1, 3, 100].map((n) => listRowPx(h, fitList(h, n).slots));
      assert.ok(heights.every((px) => px === heights[0]), `h=${h}`);
    }
  });
});

describe("listRowPx", () => {
  it("shares the space below the header between the rows", () => {
    // 7 rows is 320px; less a 45px header leaves 275px.
    assert.equal(listRowPx(7, 5), 55);
  });

  it("gives every list row at least 40px when the list is full", () => {
    for (let h = 3; h <= 12; h++) assert.ok(listRowPx(h, fitList(h, 1000).slots) >= 40, `h=${h}`);
  });
});

describe("short tiles", () => {
  it("show figures instead of a list below five rows", () => {
    assert.equal(showsStatCards({ w: 6, h: 4 }), true);
    assert.equal(showsStatCards({ w: 6, h: 5 }), false);
  });

  it("show one figure per two columns, up to what's available", () => {
    assert.deepEqual([1, 3, 4, 8, 12].map((w) => statCardCount(w, 4)), [1, 1, 2, 4, 4]);
  });
});
