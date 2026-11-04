import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findTrackerBySlug, trackerLabel, trackerPath } from "./trackers.ts";

describe("trackerLabel", () => {
    it("uses the definition's abbreviation", () => {
        assert.equal(trackerLabel({ name: "HD-Torrents", definition: { abbr: "HDT" } }), "HDT");
    });

    it("falls back to the name without a definition or abbreviation", () => {
        assert.equal(trackerLabel({ name: "HD-Torrents" }), "HD-Torrents");
        assert.equal(trackerLabel({ name: "HD-Torrents", definition: {} }), "HD-Torrents");
        assert.equal(trackerLabel({ name: "HD-Torrents", definition: { abbr: "  " } }), "HD-Torrents");
    });
});

describe("trackerPath", () => {
    it("links to the tracker by slug", () => {
        assert.equal(trackerPath({ slug: "hd-torrents" }), "/trackers/hd-torrents");
    });
});

describe("findTrackerBySlug", () => {
    const trackers = [
        { id: 1, slug: "hd-torrents" },
        { id: 2, slug: "hdtime" },
    ];

    it("finds the tracker with that slug", () => {
        assert.equal(findTrackerBySlug(trackers, "hdtime")?.id, 2);
    });

    it("ignores case and surrounding space, like the backend", () => {
        assert.equal(findTrackerBySlug(trackers, " HD-Torrents ")?.id, 1);
    });

    it("returns nothing for an unknown, empty or missing slug or list", () => {
        assert.equal(findTrackerBySlug(trackers, "nope"), undefined);
        assert.equal(findTrackerBySlug(trackers, ""), undefined);
        assert.equal(findTrackerBySlug(trackers, undefined), undefined);
        assert.equal(findTrackerBySlug(undefined, "hdtime"), undefined);
    });
});
