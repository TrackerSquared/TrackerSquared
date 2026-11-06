import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { trackerChartRange, trackerChartWindow } from "./trackerChart.ts";

describe("trackerChartRange", () => {
    it("keeps ranges the chart can show, normalising aliases", () => {
        assert.equal(trackerChartRange("1h"), "1h");
        assert.equal(trackerChartRange("7d"), "1w");
        assert.equal(trackerChartRange("30d"), "1M");
    });

    it("shows a week for a range without a fixed length", () => {
        assert.equal(trackerChartRange("all"), "1w");
        assert.equal(trackerChartRange(""), "1w");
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
