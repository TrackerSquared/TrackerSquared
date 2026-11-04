import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { supportsApiSync } from "./definitions.ts";

describe("supportsApiSync", () => {
    it("accepts multi-step definitions", () => {
        assert.equal(supportsApiSync({ steps: [{ name: "login", request: { path: "/" }, response: {} }] }), true);
    });

    it("accepts single-call definitions with request and response", () => {
        assert.equal(supportsApiSync({ request: { path: "/api/user" }, response: {} }), true);
    });

    it("rejects definitions with neither, or only half of a single call", () => {
        assert.equal(supportsApiSync({}), false);
        assert.equal(supportsApiSync({ request: { path: "/api/user" } }), false);
        assert.equal(supportsApiSync(undefined), false);
    });
});
