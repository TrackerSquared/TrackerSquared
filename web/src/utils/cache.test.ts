import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { invalidate, queryClient, toQueryKey } from "../lib/queryClient.ts";

const seed = (key: string, value: unknown) => queryClient.setQueryData(toQueryKey(key), value);
const state = (key: string) => queryClient.getQueryState(toQueryKey(key));

// Cached queries hold 24h garbage-collection timers that would keep node alive.
after(() => queryClient.clear());

describe("invalidate", () => {
    beforeEach(() => {
        queryClient.clear();
    });

    it("marks one tracker stale without touching trackers with longer ids", async () => {
        for (const id of [1, 10, 19]) {
            seed(`tracker:${id}`, id);
            seed(`tracker_stats:${id}:1w`, id);
        }

        await invalidate("tracker:1");
        await invalidate("tracker_stats:1");

        assert.equal(state("tracker:1")?.isInvalidated, true);
        assert.equal(state("tracker_stats:1:1w")?.isInvalidated, true);
        assert.equal(state("tracker:10")?.isInvalidated, false);
        assert.equal(state("tracker:19")?.isInvalidated, false);
        assert.equal(state("tracker_stats:10:1w")?.isInvalidated, false);
    });

    it("keeps the data, so a later mount can still show it", async () => {
        seed("trackers:all", ["a"]);

        await invalidate("trackers");

        assert.equal(state("trackers:all")?.isInvalidated, true);
        assert.deepEqual(queryClient.getQueryData(toQueryKey("trackers:all")), ["a"]);
    });

    it("does not treat a shared prefix as a match", async () => {
        seed("trackers:all", 1);
        seed("trackers_with_stats:1w", 2);

        await invalidate("trackers");

        assert.equal(state("trackers:all")?.isInvalidated, true);
        assert.equal(state("trackers_with_stats:1w")?.isInvalidated, false);
    });

    it("ignores a trailing colon and matches keys that end in one", async () => {
        seed("all_group_events:", 1);

        await invalidate("all_group_events:");

        assert.equal(state("all_group_events:")?.isInvalidated, true);
    });

    it("matches a RegExp against the joined key", async () => {
        seed("tracker_targets:1", 1);
        seed("tracker_stats:1:1w", 2);

        await invalidate(/^tracker_targets:/);

        assert.equal(state("tracker_targets:1")?.isInvalidated, true);
        assert.equal(state("tracker_stats:1:1w")?.isInvalidated, false);
    });

    it("marks everything stale when given no pattern", async () => {
        seed("a:1", 1);
        seed("b:1", 2);

        await invalidate();

        assert.equal(state("a:1")?.isInvalidated, true);
        assert.equal(state("b:1")?.isInvalidated, true);
    });
});

describe("queryClient defaults", () => {
    it("keeps unused data for a day rather than minutes", () => {
        const { gcTime } = queryClient.getDefaultOptions().queries ?? {};
        assert.ok(typeof gcTime === "number" && gcTime >= 86_400_000);
    });
});
