import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { capOrigins, parseOrigins, resolveOrigin, type OriginInput, type Origin } from "./navigationOrigins.ts";

const trackers = { pathname: "/trackers", search: "?sort=name", idx: 3 };
const trackersOrigin: Origin = { pathname: "/", search: "", idx: 2, label: "Dashboard" };

function input(over: Partial<OriginInput>): OriginInput {
    return {
        action: "PUSH",
        prev: trackers,
        prevOrigin: trackersOrigin,
        prevLabel: "Trackers",
        pathname: "/trackers/hdt",
        existing: undefined,
        navRoot: false,
        ...over,
    };
}

describe("resolveOrigin", () => {
    it("a push to another page comes from the previous page", () => {
        assert.deepEqual(resolveOrigin(input({})), {
            pathname: "/trackers",
            search: "?sort=name",
            idx: 3,
            label: "Trackers",
        });
    });

    it("a push on the same page (a tab) keeps the page's origin", () => {
        assert.equal(resolveOrigin(input({ pathname: "/trackers" })), trackersOrigin);
    });

    it("a replace on the same page (a filter) keeps the page's origin", () => {
        assert.equal(resolveOrigin(input({ action: "REPLACE", pathname: "/trackers" })), trackersOrigin);
    });

    it("a replace to another page stands in for the replaced entry", () => {
        assert.equal(resolveOrigin(input({ action: "REPLACE" })), trackersOrigin);
    });

    it("a replace with nothing recorded for the replaced entry has no origin", () => {
        assert.equal(resolveOrigin(input({ action: "REPLACE", prevOrigin: null })), null);
    });

    it("Back or Forward keeps what was recorded", () => {
        const existing: Origin = { pathname: "/targets", search: "", idx: 1, label: "Targets" };
        assert.equal(resolveOrigin(input({ action: "POP", existing })), existing);
    });

    it("Back to an entry with nothing recorded has no origin", () => {
        assert.equal(resolveOrigin(input({ action: "POP" })), null);
    });

    it("first load or reload uses what was recorded", () => {
        const existing: Origin = { pathname: "/targets", search: "", idx: 1, label: "Targets" };
        assert.equal(resolveOrigin(input({ action: "POP", prev: null, prevOrigin: null, existing })), existing);
        assert.equal(resolveOrigin(input({ action: "POP", prev: null, prevOrigin: null })), null);
    });

    it("a navbar link starts afresh", () => {
        assert.equal(resolveOrigin(input({ navRoot: true, pathname: "/datapoints" })), null);
    });

    it("a navbar link to the current page also starts afresh", () => {
        assert.equal(resolveOrigin(input({ navRoot: true, pathname: "/trackers" })), null);
    });
});

describe("capOrigins", () => {
    it("adds the entry", () => {
        assert.deepEqual(capOrigins({}, "a", trackersOrigin, 3), { a: trackersOrigin });
    });

    it("drops the oldest entries beyond the cap", () => {
        const map = capOrigins({ a: null, b: null, c: null }, "d", trackersOrigin, 3);
        assert.deepEqual(Object.keys(map), ["b", "c", "d"]);
    });

    it("rewriting a key makes it the newest", () => {
        const map = capOrigins({ a: null, b: null, c: null }, "a", trackersOrigin, 3);
        assert.deepEqual(Object.keys(map), ["b", "c", "a"]);
        assert.equal(capOrigins(map, "d", null, 3).a, trackersOrigin);
    });

    it("doesn't change the map it's given", () => {
        const map = { a: null };
        capOrigins(map, "b", null, 1);
        assert.deepEqual(map, { a: null });
    });
});

describe("parseOrigins", () => {
    it("keeps valid entries and nulls", () => {
        assert.deepEqual(parseOrigins({ a: trackersOrigin, b: null }), { a: trackersOrigin, b: null });
    });

    it("drops malformed entries and fills missing optional fields", () => {
        assert.deepEqual(parseOrigins({ a: { pathname: "/x" }, b: 3, c: { pathname: "/y", search: "" } }), {
            c: { pathname: "/y", search: "", idx: null, label: null },
        });
    });

    it("rejects a value that isn't an object", () => {
        assert.equal(parseOrigins([]), undefined);
        assert.equal(parseOrigins("x"), undefined);
        assert.equal(parseOrigins(null), undefined);
    });
});
