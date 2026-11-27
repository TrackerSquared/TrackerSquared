import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { supportsApiSync } from "./definitions.ts";

describe("supportsApiSync", () => {
    it("accepts a definition with one step", () => {
        assert.equal(supportsApiSync({ steps: [{ name: "stats", request: { path: "/api/user" }, response: {} }] }), true);
    });

    it("accepts a definition with several steps", () => {
        const step = { name: "stats", request: { path: "/api/user" }, response: {} };
        assert.equal(supportsApiSync({ steps: [step, { ...step, name: "extra" }] }), true);
    });

    it("rejects a definition with no steps", () => {
        assert.equal(supportsApiSync({}), false);
        assert.equal(supportsApiSync({ steps: [] }), false);
        assert.equal(supportsApiSync(undefined), false);
    });
});
