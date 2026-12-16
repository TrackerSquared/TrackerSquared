import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_JOIN, joinChanged, joinFormFrom, joinToInput, validateJoin, type JoinFormValue } from "./trackerJoin.ts";

const form = (v: Partial<JoinFormValue>): JoinFormValue => ({ ...EMPTY_JOIN, ...v });

describe("joinFormFrom", () => {
    it("starts empty for an unknown join", () => {
        assert.deepEqual(joinFormFrom(null), EMPTY_JOIN);
        assert.deepEqual(joinFormFrom({ method: null, from: null, note: null }), EMPTY_JOIN);
    });

    it("copies a saved join", () => {
        assert.deepEqual(joinFormFrom({ method: "invite", from: "gone", note: "x" }), { method: "invite", from: "gone", note: "x" });
    });
});

describe("joinToInput", () => {
    it("sends nulls rather than blanks", () => {
        assert.deepEqual(joinToInput(form({ note: "  " })), { method: null, from: null, note: null });
    });

    it("keeps a source only for an invite or recruitment", () => {
        assert.deepEqual(joinToInput(form({ method: "invite", from: "red" })), { method: "invite", from: "red", note: null });
        assert.deepEqual(joinToInput(form({ method: "recruitment", from: " red " })), { method: "recruitment", from: "red", note: null });
        assert.deepEqual(joinToInput(form({ method: "interview", from: "red" })), { method: "interview", from: null, note: null });
    });

    it("trims the note", () => {
        assert.equal(joinToInput(form({ method: "other", note: " seedbox promo " })).note, "seedbox promo");
    });
});

describe("validateJoin", () => {
    it("accepts no source, or a well-formed one", () => {
        assert.equal(validateJoin(form({}), "abc"), null);
        assert.equal(validateJoin(form({ method: "invite", from: "long-dead_1" }), "abc"), null);
    });

    it("rejects a malformed source", () => {
        assert.notEqual(validateJoin(form({ method: "invite", from: "Not A Slug" }), "abc"), null);
    });

    it("rejects the tracker itself", () => {
        assert.notEqual(validateJoin(form({ method: "invite", from: "abc" }), "abc"), null);
    });

    it("ignores a leftover source on a method that can't have one", () => {
        assert.equal(validateJoin(form({ method: "interview", from: "Not A Slug" }), "abc"), null);
    });
});

describe("joinChanged", () => {
    const saved = { method: "invite" as const, from: "red", note: null };

    it("is false when the form matches what's saved", () => {
        assert.equal(joinChanged(saved, form({ method: "invite", from: "red" })), false);
        assert.equal(joinChanged(null, form({})), false);
    });

    it("is true when any field differs", () => {
        assert.equal(joinChanged(saved, form({ method: "invite", from: "ops" })), true);
        assert.equal(joinChanged(saved, form({ method: "invite", from: "red", note: "x" })), true);
        assert.equal(joinChanged(saved, form({})), true);
    });
});
