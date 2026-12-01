import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashKey } from "@tanstack/react-query";
import { queryKeys } from "./queryKeys.ts";

const same = (a: readonly unknown[], b: readonly unknown[]) => assert.equal(hashKey(a), hashKey(b));
const differ = (a: readonly unknown[], b: readonly unknown[]) => assert.notEqual(hashKey(a), hashKey(b));

describe("queryKeys.tracker.data", () => {
    it("is the same on every visit, so a revisit hits the cache", () => {
        same(queryKeys.tracker.data(1, "1w"), queryKeys.tracker.data(1, "1w"));
    });

    it("names the range, not timestamps", () => {
        assert.deepEqual(queryKeys.tracker.data(3, "1M", "1d"), ["tracker", 3, "data", "1M", "1d"]);
    });

    it("differs per range, resolution and tracker", () => {
        const keys = new Set(
            [
                queryKeys.tracker.data(1, "1d"),
                queryKeys.tracker.data(1, "1w"),
                queryKeys.tracker.data(1, "1w", "1h"),
                queryKeys.tracker.data(2, "1w"),
            ].map(hashKey),
        );
        assert.equal(keys.size, 4);
    });

    it("gives range aliases, and ranges the chart shows as a week, the same key", () => {
        same(queryKeys.tracker.data(1, "7d"), queryKeys.tracker.data(1, "1w"));
        same(queryKeys.tracker.data(1, "all"), queryKeys.tracker.data(1, "1w"));
    });
});

describe("tracker keys for a custom range", () => {
    const from = new Date("2025-11-02T08:30:00Z");
    const to = new Date("2025-11-20T18:00:00Z");

    it("names the bounds, so a revisit hits the cache", () => {
        same(queryKeys.tracker.stats(1, { from, to }), queryKeys.tracker.stats(1, { from: new Date(from), to: new Date(to) }));
        same(queryKeys.tracker.data(1, { from, to: null }), queryKeys.tracker.data(1, { from: new Date(from), to: null }));
    });

    it("differs from every quick range and from other bounds", () => {
        differ(queryKeys.tracker.stats(1, { from, to: null }), queryKeys.tracker.stats(1, "1w"));
        differ(queryKeys.tracker.data(1, { from, to: null }), queryKeys.tracker.data(1, "1w"));
        differ(queryKeys.tracker.stats(1, { from, to }), queryKeys.tracker.stats(1, { from, to: null }));
        differ(queryKeys.tracker.data(1, { from, to }), queryKeys.tracker.data(1, { from: to, to: null }));
    });

    it("stays under the tracker's stats and data", () => {
        assert.deepEqual(queryKeys.tracker.stats(1, { from, to }).slice(0, 3), ["tracker", 1, "stats"]);
        assert.deepEqual(queryKeys.tracker.data(1, { from, to }).slice(0, 3), ["tracker", 1, "data"]);
    });
});

describe("queryKeys.trackers.withStats", () => {
    it("matches the week getTrackersWithStats asks for when no range is given", () => {
        same(queryKeys.trackers.withStats(), queryKeys.trackers.withStats({ range: "1w" }));
    });

    it("normalises range aliases", () => {
        same(queryKeys.trackers.withStats({ range: "30d" }), queryKeys.trackers.withStats({ range: "1M" }));
    });

    it("keys a custom range the same whether given as a Date or its ISO string", () => {
        const from = new Date("2026-01-01T00:00:00Z");
        same(queryKeys.trackers.withStats({ range: "", from }), queryKeys.trackers.withStats({ range: "", from: from.toISOString() }));
    });

    it("separates custom ranges", () => {
        differ(
            queryKeys.trackers.withStats({ range: "", from: new Date("2026-01-01T00:00:00Z") }),
            queryKeys.trackers.withStats({ range: "", from: new Date("2026-01-02T00:00:00Z") }),
        );
    });
});

describe("queryKeys.datapoints", () => {
    it("ignores the order of the params and the ones left out", () => {
        same(
            queryKeys.datapoints.list({ limit: 50, offset: 0, source: undefined }),
            queryKeys.datapoints.list({ offset: 0, limit: 50 }),
        );
    });

    it("keys the fleet by range only", () => {
        assert.deepEqual(queryKeys.datapoints.fleet("7d"), ["datapoints", "fleet", "1w"]);
    });
});

describe("key hierarchy", () => {
    it("keeps per-tracker queries apart from the tracker lists", () => {
        assert.notEqual(queryKeys.tracker.all[0], queryKeys.trackers.all[0]);
    });

    it("puts every per-tracker query under its tracker", () => {
        const one = queryKeys.tracker.one(4);
        for (const key of [
            queryKeys.tracker.stats(4, "1w"),
            queryKeys.tracker.data(4, "1w"),
            queryKeys.tracker.credentials(4),
            queryKeys.tracker.prowlarrIndexers(4),
        ]) {
            assert.deepEqual(key.slice(0, one.length), [...one]);
        }
    });
});
