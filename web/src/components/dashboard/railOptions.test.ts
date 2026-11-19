import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { orderTrackers, parseRailOptions } from "./railOptions.ts";

const item = (slug: string) => ({ tracker: { slug } });
const slugs = (items: { tracker: { slug: string } }[]) => items.map((i) => i.tracker.slug);

describe("parseRailOptions", () => {
  it("keeps non-empty, unrepeated tracker slugs in order", () => {
    assert.deepEqual(parseRailOptions({ order: ["c", "a", "c", 2, "", null, "b"] }), { order: ["c", "a", "b"] });
  });

  it("has no order when none is stored", () => {
    assert.deepEqual(parseRailOptions(undefined), { order: [] });
    assert.deepEqual(parseRailOptions({ order: "a,b" }), { order: [] });
  });

  // Orders saved before trackers were keyed by slug hold ids; the rail falls
  // back to its default order rather than guessing which tracker each meant.
  it("drops an order saved as tracker ids", () => {
    assert.deepEqual(parseRailOptions({ order: [3, 1, 2] }), { order: [] });
  });
});

describe("orderTrackers", () => {
  it("puts trackers in the chosen order", () => {
    assert.deepEqual(slugs(orderTrackers([item("a"), item("b"), item("c")], ["c", "a", "b"])), ["c", "a", "b"]);
  });

  it("puts trackers the order doesn't mention after, as they were", () => {
    assert.deepEqual(slugs(orderTrackers([item("a"), item("b"), item("c"), item("d")], ["d", "b"])), ["d", "b", "a", "c"]);
  });

  it("ignores slugs of trackers that no longer exist", () => {
    assert.deepEqual(slugs(orderTrackers([item("a"), item("b")], ["gone", "b"])), ["b", "a"]);
  });

  it("doesn't change the list it was given", () => {
    const list = [item("a"), item("b")];
    orderTrackers(list, ["b", "a"]);
    assert.deepEqual(slugs(list), ["a", "b"]);
  });
});
