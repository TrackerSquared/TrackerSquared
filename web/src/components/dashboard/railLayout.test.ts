import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  STRIP_BORDER_PX,
  STRIP_DIVIDER_PX,
  stripLayout,
  GRID_CHROME_PX,
  GRID_GAP_PX,
  cardDetail,
  gridColumns,
  sliderColumns,
  railFitRows,
  railGrid,
  railShape,
} from "./railLayout.ts";
import { tileHeightPx } from "./layout.ts";

describe("railShape", () => {
  it("is a strip when two rows tall, whatever the width", () => {
    assert.equal(railShape({ w: 12, h: 2 }), "strip");
    assert.equal(railShape({ w: 1, h: 2 }), "strip");
  });

  it("is a grid when three or more rows tall, whatever the width", () => {
    assert.equal(railShape({ w: 2, h: 3 }), "grid");
    assert.equal(railShape({ w: 4, h: 3 }), "grid");
    assert.equal(railShape({ w: 12, h: 8 }), "grid");
  });
});

describe("stripLayout", () => {
  // The strip's length for n cells: cells, dividers between, border round.
  const length = (cellPx: number, n: number) => n * cellPx + (n - 1) * STRIP_DIVIDER_PX + 2 * STRIP_BORDER_PX;

  it("makes cells square, filling the strip's height", () => {
    assert.equal(stripLayout(1100, 80, 5).cellPx, 80 - 2 * STRIP_BORDER_PX);
  });

  it("shows only as many trackers as there are, however long the room", () => {
    assert.equal(stripLayout(1100, 80, 2).shown, 2);
  });

  it("shows as many whole cells as fit, and no part of another", () => {
    for (const width of [200, 356, 500, 799, 800, 1100]) {
      const { cellPx, shown } = stripLayout(width, 80, 100);
      assert.ok(length(cellPx, shown) <= width, `width=${width}: ${shown} overflow`);
      assert.ok(length(cellPx, shown + 1) > width, `width=${width}: room for one more`);
    }
  });

  it("fits a cell exactly when the room is exactly that long", () => {
    const cell = 78;
    assert.equal(stripLayout(length(cell, 4), cell + 2 * STRIP_BORDER_PX, 10).shown, 4);
  });

  it("always shows at least one tracker", () => {
    assert.equal(stripLayout(40, 80, 5).shown, 1);
  });

  it("shows nothing when there are no trackers", () => {
    assert.equal(stripLayout(1100, 80, 0).shown, 0);
  });
});

describe("railGrid", () => {
  it("adds one card row for each row of height until every tracker fits", () => {
    // 12 wide is 6 cards a row; 30 trackers need 5 rows.
    assert.deepEqual([3, 4, 5, 6, 7, 8, 9].map((h) => railGrid({ w: 12, h }, 30).rows), [1, 2, 3, 4, 5, 5, 5]);
  });

  it("stretches the rows to fill the tile exactly", () => {
    for (let h = 3; h <= 12; h++) {
      const g = railGrid({ w: 8, h }, 11);
      const used = g.rows * g.cardPx + (g.rows - 1) * GRID_GAP_PX;
      assert.ok(Math.abs(used - (tileHeightPx(h) - GRID_CHROME_PX)) < 1e-9, `h=${h}`);
    }
  });

  it("keeps cards tall enough for their smallest form", () => {
    for (let h = 3; h <= 24; h++) {
      const g = railGrid({ w: 12, h }, 1000);
      assert.ok(g.cardPx >= 38, `h=${h}: ${g.cardPx}px`);
    }
  });

  it("gives spare height to taller, more detailed cards", () => {
    // 11 trackers at 12 wide need two rows; more height grows the cards.
    assert.equal(cardDetail(railGrid({ w: 12, h: 4 }, 11).cardPx), "compact");
    assert.equal(cardDetail(railGrid({ w: 12, h: 5 }, 11).cardPx), "full");
    assert.equal(cardDetail(railGrid({ w: 12, h: 6 }, 11).cardPx), "stats");
  });

  it("counts the cards on a page", () => {
    assert.deepEqual(railGrid({ w: 8, h: 4 }, 11).perPage, 8);
  });
});

describe("cardDetail", () => {
  it("shows more as cards get taller", () => {
    assert.deepEqual([40, 56, 71, 72, 91, 92].map(cardDetail), ["compact", "status", "status", "full", "full", "stats"]);
  });
});

describe("railFitRows", () => {
  it("stops a grid once every card fits and shows everything", () => {
    // Two rows of 92px+ cards need 6 rows of height.
    assert.equal(railFitRows(12, 11, 2, 24), 6);
  });

  it("stops at the maximum", () => {
    assert.equal(railFitRows(12, 500, 2, 24), 24);
  });
});

describe("grid helpers", () => {
  it("gives a card about two grid columns", () => {
    assert.deepEqual([1, 4, 5, 12].map(gridColumns), [1, 2, 2, 6]);
  });
});

describe("sliderColumns", () => {
  const items = [1, 2, 3, 4, 5, 6, 7];

  it("fills columns down then across, with one spare either side", () => {
    assert.deepEqual(sliderColumns(items, 0, 2, 2), [[6, 7], [1, 2], [3, 4], [5, 6]]);
  });

  it("moves one column per step and wraps round with no gaps", () => {
    assert.deepEqual(sliderColumns(items, 1, 2, 2), [[1, 2], [3, 4], [5, 6], [7, 1]]);
    assert.deepEqual(sliderColumns(items, 3, 2, 2), [[5, 6], [7, 1], [2, 3], [4, 5]]);
    assert.deepEqual(sliderColumns(items, -1, 2, 2), [[4, 5], [6, 7], [1, 2], [3, 4]]);
  });

  it("moves one tracker per step with a single row", () => {
    assert.deepEqual(sliderColumns(items, 6, 1, 3), [[6], [7], [1], [2], [3]]);
  });
});
