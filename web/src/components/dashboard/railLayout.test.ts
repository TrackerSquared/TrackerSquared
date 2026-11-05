import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  COLUMN_GAP_PX,
  COLUMN_PADDING_PX,
  DISTINCT_GAP_PX,
  railIsDistinct,
  stripLayout,
  GRID_CHROME_PX,
  GRID_GAP_PX,
  cardDetail,
  columnCapacity,
  gridColumns,
  sliderColumns,
  railCapacity,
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

  it("is a column when tall and three columns or narrower", () => {
    assert.equal(railShape({ w: 1, h: 3 }), "column");
    assert.equal(railShape({ w: 3, h: 10 }), "column");
  });

  it("is a grid when tall and wider than three columns", () => {
    assert.equal(railShape({ w: 4, h: 3 }), "grid");
    assert.equal(railShape({ w: 12, h: 8 }), "grid");
  });
});

describe("railIsDistinct", () => {
  it("is true for strips and one-wide columns only", () => {
    assert.deepEqual(
      [{ w: 12, h: 2 }, { w: 1, h: 2 }, { w: 1, h: 8 }, { w: 2, h: 8 }, { w: 6, h: 4 }].map(railIsDistinct),
      [true, true, true, false, false]
    );
  });

  it("keeps a distinct column's cards between 40px and 44px tall", () => {
    for (let h = 3; h <= 24; h++) {
      const n = columnCapacity(h);
      const chip = (tileHeightPx(h) - DISTINCT_GAP_PX * (n - 1)) / n;
      assert.ok(chip >= 40 && chip <= 44, `h=${h}: ${chip}px`);
    }
  });
});

describe("stripLayout", () => {
  it("shows every card when they fit", () => {
    // Ten 44px cards with 4px gaps need 476px.
    assert.deepEqual(stripLayout(476, 44, 10), { slides: false, visible: 10 });
  });

  it("slides when they don't, fitting whole cards between the arrows", () => {
    // 475px less two 36px arrows is 403px: eight cards.
    assert.deepEqual(stripLayout(475, 44, 10), { slides: true, visible: 8 });
    assert.deepEqual(stripLayout(250, 44, 10), { slides: true, visible: 3 });
  });

  it("always shows at least one card, and slides with fewer shown than there are", () => {
    assert.deepEqual(stripLayout(20, 44, 3), { slides: true, visible: 1 });
    assert.ok(stripLayout(2000, 80, 30).visible < 30);
  });
});

describe("column", () => {
  it("adds one chip for each row of height", () => {
    assert.deepEqual([3, 4, 5, 6, 7, 12].map(columnCapacity), [3, 4, 5, 6, 7, 12]);
  });

  it("keeps chips at least 33px tall once they stretch to fill", () => {
    for (let h = 3; h <= 24; h++) {
      const n = columnCapacity(h);
      const chip = (tileHeightPx(h) - 2 * COLUMN_PADDING_PX - COLUMN_GAP_PX * (n - 1)) / n;
      assert.ok(chip >= 33 && chip <= 42, `h=${h}: ${chip}px`);
    }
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
    assert.equal(railCapacity({ w: 8, h: 4 }, 11), 8);
    assert.equal(railCapacity({ w: 12, h: 2 }, 11), Infinity);
    assert.equal(railCapacity({ w: 1, h: 5 }, 11), 5);
  });
});

describe("cardDetail", () => {
  it("shows more as cards get taller", () => {
    assert.deepEqual([40, 56, 71, 72, 91, 92].map(cardDetail), ["compact", "status", "status", "full", "full", "stats"]);
  });
});

describe("railFitRows", () => {
  it("stops a column once every tracker has a chip", () => {
    assert.equal(railFitRows(1, 11, 2, 24), 11);
    assert.equal(railFitRows(3, 1, 2, 24), 3);
  });

  it("stops a grid once every card fits and shows everything", () => {
    // Two rows of 92px+ cards need 6 rows of height.
    assert.equal(railFitRows(12, 11, 2, 24), 6);
  });

  it("stops at the maximum", () => {
    assert.equal(railFitRows(1, 500, 2, 24), 24);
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
