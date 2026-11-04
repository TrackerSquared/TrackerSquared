import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatVersion, formatCommit } from "./version.ts";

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
});
