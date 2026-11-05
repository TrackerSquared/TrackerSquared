import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { queryCache, keyMatches } from "./cache.ts";

describe("keyMatches", () => {
    it("matches the key itself and keys nested under it", () => {
        assert.equal(keyMatches("tracker:1", "tracker:1"), true);
        assert.equal(keyMatches("tracker_stats:1:1w", "tracker_stats:1"), true);
    });

    it("does not match keys that only share leading characters", () => {
        assert.equal(keyMatches("tracker:10", "tracker:1"), false);
        assert.equal(keyMatches("tracker_stats:12:1w", "tracker_stats:1"), false);
        assert.equal(keyMatches("trackers_with_stats:1w:::", "trackers"), false);
    });

    it("does not match a pattern found in the middle of a key", () => {
        assert.equal(keyMatches("foo:tracker:1", "tracker:1"), false);
    });

    it("treats a trailing colon as nested keys only", () => {
        assert.equal(keyMatches("tracker:1", "tracker:"), true);
        assert.equal(keyMatches("tracker", "tracker:"), false);
    });
});

describe("queryCache.invalidate", () => {
    it("clears one tracker without touching trackers with longer ids", () => {
        queryCache.clear();
        for (const id of [1, 10, 19]) {
            queryCache.set(`tracker:${id}`, id);
            queryCache.set(`tracker_stats:${id}:1w`, id);
        }

        queryCache.invalidate("tracker:1");
        queryCache.invalidate("tracker_stats:1");

        assert.equal(queryCache.has("tracker:1"), false);
        assert.equal(queryCache.has("tracker_stats:1:1w"), false);
        assert.equal(queryCache.has("tracker:10"), true);
        assert.equal(queryCache.has("tracker:19"), true);
        assert.equal(queryCache.has("tracker_stats:10:1w"), true);
    });

    it("only notifies listeners whose keys were invalidated", () => {
        queryCache.clear();
        const calls: string[] = [];
        const unsubs = ["tracker:1", "tracker:10"].map((key) =>
            queryCache.subscribe(key, () => calls.push(key)),
        );

        queryCache.invalidate("tracker:1");
        unsubs.forEach((u) => u());

        assert.deepEqual(calls, ["tracker:1"]);
    });
});
