import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { orderTrackers, parseRailOptions } from "./railOptions.ts";

const item = (id: number) => ({ tracker: { id } });
const ids = (items: { tracker: { id: number } }[]) => items.map((i) => i.tracker.id);

describe("parseRailOptions", () => {
  it("keeps whole, unrepeated tracker ids in order", () => {
    assert.deepEqual(parseRailOptions({ order: [3, 1, 3, "2", 1.5, null, 2] }), { order: [3, 1, 2] });
  });

  it("has no order when none is stored", () => {
    assert.deepEqual(parseRailOptions(undefined), { order: [] });
    assert.deepEqual(parseRailOptions({ order: "1,2" }), { order: [] });
  });
});

describe("orderTrackers", () => {
  it("puts trackers in the chosen order", () => {
    assert.deepEqual(ids(orderTrackers([item(1), item(2), item(3)], [3, 1, 2])), [3, 1, 2]);
  });

  it("puts trackers the order doesn't mention after, as they were", () => {
    assert.deepEqual(ids(orderTrackers([item(1), item(2), item(3), item(4)], [4, 2])), [4, 2, 1, 3]);
  });

  it("ignores ids of trackers that no longer exist", () => {
    assert.deepEqual(ids(orderTrackers([item(1), item(2)], [9, 2])), [2, 1]);
  });

  it("doesn't change the list it was given", () => {
    const list = [item(1), item(2)];
    orderTrackers(list, [2, 1]);
    assert.deepEqual(ids(list), [1, 2]);
  });
});
