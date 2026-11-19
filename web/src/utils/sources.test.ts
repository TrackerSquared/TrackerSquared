import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { datapointKey, describeDuration, healthSeverity, matchesHealth, newestSync, sourceProblems, trackerHealth, worstSourceStatus } from "./sources.ts";
import type { Source, SourceStatus } from "../types/tracker";

function source(status: SourceStatus, name: Source["source"] = "api"): Source {
    return { source: name, frequency: 3600, status, last_sync: null };
}

describe("source utilities", () => {
    describe("newestSync", () => {
        it("returns the latest sync across sources", () => {
            const older = { ...source("ok"), last_sync: new Date("2026-11-01T00:00:00Z") };
            const newer = { ...source("stale", "qui"), last_sync: new Date("2026-11-03T00:00:00Z") };
            assert.equal(newestSync([older, newer, source("new", "userscript")])?.toISOString(), "2026-11-03T00:00:00.000Z");
        });

        it("returns null when no source has synced", () => {
            assert.equal(newestSync([source("new")]), null);
            assert.equal(newestSync([]), null);
        });
    });

    describe("worstSourceStatus", () => {
        it("returns null when no sources are enabled", () => {
            assert.equal(worstSourceStatus([]), null);
        });

        it("ranks stale > error > new > ok", () => {
            assert.equal(worstSourceStatus([source("ok"), source("new", "qui")]), "new");
            assert.equal(worstSourceStatus([source("new"), source("error", "qui")]), "error");
            assert.equal(worstSourceStatus([source("error"), source("stale", "qui"), source("ok", "userscript")]), "stale");
        });
    });

    describe("trackerHealth", () => {
        it("is null for paused trackers, whatever their sources", () => {
            assert.equal(trackerHealth(false, [source("stale")]), null);
            assert.equal(trackerHealth(false, []), null);
        });

        it("is 'none' for active trackers without sources", () => {
            assert.equal(trackerHealth(true, []), "none");
        });

        it("is the worst source status otherwise", () => {
            assert.equal(trackerHealth(true, [source("ok"), source("stale", "qui")]), "stale");
        });
    });

    describe("healthSeverity", () => {
        it("orders paused last and 'none' between error and new", () => {
            const order = (["ok", "new", null, "none", "error", "stale"] as const)
                .slice()
                .sort((a, b) => healthSeverity(b) - healthSeverity(a));
            assert.deepEqual(order, ["stale", "error", "none", "new", "ok", null]);
        });
    });

    describe("matchesHealth", () => {
        const mixed = [source("stale"), source("error", "qui")];

        it("matches problem states on any source", () => {
            assert.equal(matchesHealth(true, mixed, "stale"), true);
            assert.equal(matchesHealth(true, mixed, "error"), true);
            assert.equal(matchesHealth(true, mixed, "new"), false);
        });

        it("only counts 'ok' when every source is OK", () => {
            assert.equal(matchesHealth(true, [source("ok"), source("new", "qui")], "ok"), false);
            assert.equal(matchesHealth(true, [source("ok"), source("ok", "qui")], "ok"), true);
            assert.equal(matchesHealth(true, [], "ok"), false);
        });

        it("matches 'none' only without sources, and never paused trackers", () => {
            assert.equal(matchesHealth(true, [], "none"), true);
            assert.equal(matchesHealth(false, [], "none"), false);
            assert.equal(matchesHealth(false, mixed, "stale"), false);
        });

        it("matches 'attention' when any source is stale or failing, on active trackers only", () => {
            assert.equal(matchesHealth(true, [source("ok"), source("stale", "qui")], "attention"), true);
            assert.equal(matchesHealth(true, [source("error")], "attention"), true);
            assert.equal(matchesHealth(true, [source("ok"), source("new", "qui")], "attention"), false);
            assert.equal(matchesHealth(true, [], "attention"), false);
            assert.equal(matchesHealth(false, mixed, "attention"), false);
        });
    });

    describe("describeDuration", () => {
        it("uses the largest whole unit", () => {
            assert.equal(describeDuration(30), "less than a minute");
            assert.equal(describeDuration(60), "1 minute");
            assert.equal(describeDuration(3 * 3600 + 59), "3 hours");
            assert.equal(describeDuration(2 * 86400), "2 days");
        });
    });

    describe("sourceProblems", () => {
        const now = new Date("2026-01-04T00:00:00Z").getTime();
        const threeDaysAgo = new Date("2026-01-01T00:00:00Z");

        it("explains stale polled sources with their expected interval", () => {
            const qui: Source = { source: "qui", frequency: 3600, status: "stale", last_sync: threeDaysAgo };
            assert.deepEqual(sourceProblems(true, [qui], now), [
                {
                    source: "qui",
                    status: "stale",
                    message: "no data for 3 days (expected every hour)",
                    shortMessage: "qui stale · 3 days",
                },
            ]);
        });

        it("leaves out the interval for userscripts, which aren't polled", () => {
            const us: Source = { source: "userscript", frequency: 3600, status: "stale", last_sync: threeDaysAgo };
            assert.equal(sourceProblems(true, [us], now)[0].message, "no data for 3 days");
        });

        it("ignores healthy sources and paused trackers, and puts stale first", () => {
            const list = [source("ok"), source("error", "qui"), source("stale", "userscript")];
            assert.deepEqual(sourceProblems(true, list, now).map((p) => p.status), ["stale", "error"]);
            assert.deepEqual(sourceProblems(false, list, now), []);
        });
    });

    describe("datapointKey", () => {
        it("tells apart points from different sources at the same time", () => {
            const timestamp = new Date("2026-01-01T00:00:00Z");
            const a = datapointKey({ tracker_slug: "t1", timestamp, source: "api" });
            const b = datapointKey({ tracker_slug: "t1", timestamp, source: "qui" });
            assert.notEqual(a, b);
        });
    });
});
