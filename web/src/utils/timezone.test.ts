import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    instantToZonedWallTime,
    isValidTimeZone,
    listTimeZones,
    toWholeSecondRFC3339,
    zonedWallTimeToInstant,
} from "./timezone.ts";

const iso = (d: Date | null) => d?.toISOString() ?? null;

describe("zonedWallTimeToInstant", () => {
    it("reads a winter time in Paris as UTC+1", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-01-15T18:00", "Europe/Paris")), "2026-01-15T17:00:00.000Z");
    });

    it("reads a summer time in Paris as UTC+2", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-07-15T18:00", "Europe/Paris")), "2026-07-15T16:00:00.000Z");
    });

    it("reads New York with its own offsets", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-01-15T09:30", "America/New_York")), "2026-01-15T14:30:00.000Z");
        assert.equal(iso(zonedWallTimeToInstant("2026-07-15T09:30", "America/New_York")), "2026-07-15T13:30:00.000Z");
    });

    it("leaves UTC as it is, seconds included", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-03-01T00:00:45", "UTC")), "2026-03-01T00:00:45.000Z");
    });

    it("handles a zone with a half-hour offset", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-01-15T12:00", "Asia/Kolkata")), "2026-01-15T06:30:00.000Z");
    });

    it("gives null for a time skipped when the clocks go forward", () => {
        assert.equal(zonedWallTimeToInstant("2026-03-29T02:30", "Europe/Paris"), null);
        assert.equal(zonedWallTimeToInstant("2026-03-08T02:30", "America/New_York"), null);
    });

    it("gives the earlier instant for a time repeated when the clocks go back", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-10-25T02:30", "Europe/Paris")), "2026-10-25T00:30:00.000Z");
        assert.equal(iso(zonedWallTimeToInstant("2026-11-01T01:30", "America/New_York")), "2026-11-01T05:30:00.000Z");
    });

    it("reads the times either side of a change correctly", () => {
        assert.equal(iso(zonedWallTimeToInstant("2026-03-29T01:59", "Europe/Paris")), "2026-03-29T00:59:00.000Z");
        assert.equal(iso(zonedWallTimeToInstant("2026-03-29T03:00", "Europe/Paris")), "2026-03-29T01:00:00.000Z");
    });

    it("gives null for a malformed time", () => {
        assert.equal(zonedWallTimeToInstant("", "UTC"), null);
        assert.equal(zonedWallTimeToInstant("2026-01-15 18:00", "UTC"), null);
        assert.equal(zonedWallTimeToInstant("tomorrow", "UTC"), null);
    });
});

describe("instantToZonedWallTime", () => {
    it("gives the wall time in the zone", () => {
        assert.equal(instantToZonedWallTime(new Date("2026-07-15T16:00:00Z"), "Europe/Paris"), "2026-07-15T18:00");
        assert.equal(instantToZonedWallTime(new Date("2026-01-15T14:30:00Z"), "America/New_York"), "2026-01-15T09:30");
    });

    it("keeps seconds only when there are some", () => {
        assert.equal(instantToZonedWallTime(new Date("2026-01-15T10:20:30Z"), "UTC"), "2026-01-15T10:20:30");
        assert.equal(instantToZonedWallTime(new Date("2026-01-15T10:20:00Z"), "UTC"), "2026-01-15T10:20");
    });

    it("shows midnight as 00, not 24", () => {
        assert.equal(instantToZonedWallTime(new Date("2026-01-15T00:00:00Z"), "UTC"), "2026-01-15T00:00");
    });

    it("round-trips with zonedWallTimeToInstant", () => {
        const at = new Date("2026-10-25T00:30:00Z");
        assert.equal(iso(zonedWallTimeToInstant(instantToZonedWallTime(at, "Europe/Paris"), "Europe/Paris")), at.toISOString());
    });
});

describe("toWholeSecondRFC3339", () => {
    it("drops the fraction of a second", () => {
        assert.equal(toWholeSecondRFC3339(new Date("2026-01-15T18:00:05.987Z")), "2026-01-15T18:00:05.000Z");
    });
});

describe("time zone lists", () => {
    it("include UTC and known IANA zones, sorted", () => {
        const zones = listTimeZones();
        assert.ok(zones.includes("UTC"));
        assert.ok(zones.includes("Europe/Paris"));
        assert.deepEqual(zones, [...zones].sort());
    });

    it("tell known zones from unknown ones", () => {
        assert.ok(isValidTimeZone("Europe/Paris"));
        assert.ok(!isValidTimeZone("CET/Nowhere"));
    });
});
