import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatVersion, formatCommit, sameVersion } from "./version.ts";

describe("version utilities", () => {
    describe("formatVersion", () => {
        it("returns 'dev' when string is empty or undefined", () => {
            assert.equal(formatVersion(undefined), "dev");
            assert.equal(formatVersion(""), "dev");
        });

        it("preserves 'dev' string", () => {
            assert.equal(formatVersion("dev"), "dev");
        });

        it("prepends 'v' when version starts with a number", () => {
            assert.equal(formatVersion("2.0.0"), "v2.0.0");
            assert.equal(formatVersion("1.0.0"), "v1.0.0");
        });

        it("keeps existing 'v' prefix intact", () => {
            assert.equal(formatVersion("v1.2.3"), "v1.2.3");
            assert.equal(formatVersion("v1.2.3-dirty"), "v1.2.3-dirty");
            assert.equal(formatVersion("v1.2.3-1-gdeadbee"), "v1.2.3-1-gdeadbee");
        });
    });

    describe("formatCommit", () => {
        it("returns 'Latest build' for none or undefined", () => {
            assert.equal(formatCommit(undefined), "Latest build");
            assert.equal(formatCommit(""), "Latest build");
            assert.equal(formatCommit("none"), "Latest build");
        });

        it("formats commit hash with short prefix", () => {
            assert.equal(formatCommit("abc1234"), "Commit abc1234");
            assert.equal(formatCommit("deadbeefcafef00d0123456789abcdef01234567"), "Commit deadbee");
        });
    });

    describe("sameVersion", () => {
        it("matches identical versions", () => {
            assert.equal(sameVersion("0.3.3", "0.3.3"), true);
            assert.equal(sameVersion("v0.3.3", "v0.3.3"), true);
        });

        it("ignores a leading 'v' on either side", () => {
            assert.equal(sameVersion("v0.3.3", "0.3.3"), true);
            assert.equal(sameVersion("0.3.3", "v0.3.3"), true);
        });

        it("does not match different releases", () => {
            assert.equal(sameVersion("0.3.2", "0.3.3"), false);
            assert.equal(sameVersion("0.3.3", "0.3.30"), false);
        });

        it("does not match a build past a release", () => {
            assert.equal(sameVersion("v0.3.3-1-gdeadbee", "0.3.3"), false);
            assert.equal(sameVersion("v0.3.3-dirty", "0.3.3"), false);
        });

        it("treats dev and missing versions as matching nothing", () => {
            assert.equal(sameVersion("dev", "0.3.3"), false);
            assert.equal(sameVersion(undefined, "0.3.3"), false);
            assert.equal(sameVersion("", ""), false);
            assert.equal(sameVersion(undefined, undefined), false);
        });

        it("only strips 'v' before a digit", () => {
            assert.equal(sameVersion("vnext", "next"), false);
        });
    });
});
