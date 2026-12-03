import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatLength, parseDuration } from "./duration.ts";

describe("parseDuration", () => {
    it("reads a single unit", () => {
        assert.equal(parseDuration("36h"), 36 * 3600);
        assert.equal(parseDuration("90m"), 90 * 60);
        assert.equal(parseDuration("1w"), 7 * 86400);
    });

    it("adds up several parts", () => {
        assert.equal(parseDuration("2d 6h"), 2 * 86400 + 6 * 3600);
    });

    it("accepts decimals, surrounding spaces and capitals", () => {
        assert.equal(parseDuration("  1.5D "), 1.5 * 86400);
    });

    it("reads seconds", () => {
        assert.equal(parseDuration("1m 30s"), 90);
    });

    it("rejects anything else", () => {
        for (const bad of ["", "12", "h", "2 d", "-1h", "1y", "1x", "1h,2m", "0h", "0m 0h"]) {
            assert.equal(parseDuration(bad), null, bad);
        }
    });
});

describe("formatLength", () => {
    it("writes every non-zero unit, largest first", () => {
        assert.equal(formatLength(2 * 86400), "2d");
        assert.equal(formatLength(36 * 3600), "1d 12h");
        assert.equal(formatLength(86400 + 3600 + 65), "1d 1h 1m 5s");
    });

    it("doesn't use weeks, so a preset-like value stays readable", () => {
        assert.equal(formatLength(7 * 86400), "7d");
    });

    it("writes zero as 0s", () => {
        assert.equal(formatLength(0), "0s");
    });

    it("round-trips through parseDuration", () => {
        for (const seconds of [1, 59, 90, 3600, 36 * 3600, 90061, 30 * 86400]) {
            assert.equal(parseDuration(formatLength(seconds)), seconds);
        }
    });
});
