import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { trackerChartWindow, trackerDataKey } from "./trackerChart.ts";

describe("trackerDataKey", () => {
    it("is the same on every visit, so a revisit hits the cache", () => {
        assert.equal(trackerDataKey(1, "1w"), trackerDataKey(1, "1w"));
    });

    it("contains no timestamps", () => {
        assert.equal(trackerDataKey(3, "1M", "1d"), "tracker_data:3:1M:1d");
    });

    it("differs per range, resolution and tracker", () => {
        const keys = new Set([
            trackerDataKey(1, "1d"),
            trackerDataKey(1, "1w"),
            trackerDataKey(1, "1w", "1h"),
            trackerDataKey(2, "1w"),
        ]);
        assert.equal(keys.size, 4);
    });

    it("gives range aliases the same key", () => {
        assert.equal(trackerDataKey(1, "7d"), trackerDataKey(1, "1w"));
        assert.equal(trackerDataKey(1, "30d"), trackerDataKey(1, "1M"));
    });

    it("keys a range without a fixed length as the week it shows", () => {
        assert.equal(trackerDataKey(1, "all"), trackerDataKey(1, "1w"));
    });
});

describe("trackerChartWindow", () => {
    const now = new Date("2026-01-15T12:00:00Z");

    it("ends now and reaches back by the range", () => {
        assert.deepEqual(trackerChartWindow("1h", now), { from: new Date("2026-01-15T11:00:00Z"), to: now });
        assert.deepEqual(trackerChartWindow("1M", now), { from: new Date("2025-12-16T12:00:00Z"), to: now });
    });

    it("shows a week for a range without a fixed length", () => {
        assert.deepEqual(trackerChartWindow("all", now), { from: new Date("2026-01-08T12:00:00Z"), to: now });
    });
});
