import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { escapeGjsonKey, toGjsonPath } from "./gjsonPath.ts";

// Each was checked against gjson itself: the path finds the value at those keys.
describe("toGjsonPath", () => {
    it("joins plain keys with dots", () => {
        assert.equal(toGjsonPath(["response", "userstats", "uploaded"]), "response.userstats.uploaded");
    });

    it("uses array indexes as they are", () => {
        assert.equal(toGjsonPath(["torrents", 0, "size"]), "torrents.0.size");
    });

    it("escapes characters gjson reads as syntax", () => {
        assert.equal(toGjsonPath(["size.bytes", "a*b", "why?", "x|y", "#count", "@me", "!no", "back\\slash"]),
            "size\\.bytes.a\\*b.why\\?.x\\|y.\\#count.\\@me.\\!no.back\\\\slash");
    });

    it("leaves the characters gjson reads as text", () => {
        assert.equal(escapeGjsonKey("seed_time-avg:1 day"), "seed_time-avg:1 day");
        assert.equal(escapeGjsonKey("téléchargé"), "téléchargé");
    });

    it("escapes brackets, quotes and comparison characters too", () => {
        assert.equal(escapeGjsonKey(`a(b)[c]{d}"e'=<>%`), `a\\(b\\)\\[c\\]\\{d\\}\\"e\\'\\=\\<\\>\\%`);
    });

    it("gives an empty path for the whole document", () => {
        assert.equal(toGjsonPath([]), "");
    });
});
