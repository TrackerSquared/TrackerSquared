import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isUpdatePending } from "./updateNotice.ts";

const outdated = { version: "v0.3.2", commit: "abc1234", latest_version: "v0.3.3", update_available: true };

describe("isUpdatePending", () => {
    it("flags an update nobody has looked at yet", () => {
        assert.equal(isUpdatePending(outdated, null), true);
    });

    it("stops flagging once that release has been seen", () => {
        assert.equal(isUpdatePending(outdated, "v0.3.3"), false);
    });

    it("flags again when a newer release than the one seen comes out", () => {
        assert.equal(isUpdatePending({ ...outdated, latest_version: "v0.4.0" }, "v0.3.3"), true);
    });

    it("does not flag when up to date", () => {
        assert.equal(isUpdatePending({ ...outdated, version: "v0.3.3", update_available: false }, null), false);
    });

    it("does not flag when the server can't say (dev, prerelease, not checked)", () => {
        assert.equal(isUpdatePending({ version: "dev", commit: "none", latest_version: "v0.3.3" }, null), false);
        assert.equal(isUpdatePending({ version: "v0.3.2", commit: "abc1234" }, null), false);
    });

    it("does not flag without a latest version to point at", () => {
        assert.equal(isUpdatePending({ version: "v0.3.2", commit: "abc1234", update_available: true }, null), false);
    });

    it("does not flag before the version has loaded", () => {
        assert.equal(isUpdatePending(null, null), false);
        assert.equal(isUpdatePending(undefined, null), false);
    });
});
