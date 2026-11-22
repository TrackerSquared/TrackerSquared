import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { suggestQuiGroup } from "./trackerMatching.ts";

const groups = ["Aither", "Blutopia", "TorrentLeech", "HD-Torrents", "LST"];

describe("suggestQuiGroup", () => {
    it("matches the tracker name exactly", () => {
        assert.equal(suggestQuiGroup(groups, "Aither", "aither"), "Aither");
    });

    it("ignores case, spaces and punctuation", () => {
        assert.equal(suggestQuiGroup(groups, "Torrent Leech", "tl"), "TorrentLeech");
        assert.equal(suggestQuiGroup(groups, "HD Torrents", "hdt"), "HD-Torrents");
    });

    it("matches on the slug when the name differs", () => {
        assert.equal(suggestQuiGroup(groups, "LST.gg", "lst"), "LST");
    });

    it("prefers an exact match over a partial one", () => {
        assert.equal(suggestQuiGroup(["Aither", "Aither Archive"], "Aither", "aither"), "Aither");
    });

    it("uses a single partial match", () => {
        assert.equal(suggestQuiGroup(groups, "Blutopia Tracker", "blu"), "Blutopia");
    });

    it("returns null when more than one group partially matches", () => {
        assert.equal(suggestQuiGroup(["Torrent Day", "TorrentLeech"], "Torrent", "t"), null);
    });

    it("returns null when nothing matches", () => {
        assert.equal(suggestQuiGroup(groups, "Redacted", "red"), null);
        assert.equal(suggestQuiGroup([], "Aither", "aither"), null);
        assert.equal(suggestQuiGroup(groups, "", ""), null);
    });
});
