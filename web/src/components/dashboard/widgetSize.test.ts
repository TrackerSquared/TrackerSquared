import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { atLeast, blocksThatFit, listCapacity } from "./widgetSize.ts";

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
