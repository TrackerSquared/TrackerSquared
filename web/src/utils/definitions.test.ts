import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { apiReadsJoinDate, supportsApiSync } from "./definitions.ts";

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

describe("apiReadsJoinDate", () => {
    const step = { name: "stats", request: { path: "/api/user" }, response: {} };

    it("accepts a definition whose step reads the join date", () => {
        assert.equal(apiReadsJoinDate({ steps: [{ ...step, response: { join_date: { path: "created_at" } } }] }), true);
    });

    it("accepts the join date from any step", () => {
        assert.equal(apiReadsJoinDate({ steps: [step, { ...step, name: "profile", response: { join_date: { path: "joined" } } }] }), true);
    });

    it("rejects steps that don't read the join date", () => {
        assert.equal(apiReadsJoinDate({ steps: [step] }), false);
    });

    it("rejects a definition with no API", () => {
        assert.equal(apiReadsJoinDate({}), false);
        assert.equal(apiReadsJoinDate(undefined), false);
    });
});
