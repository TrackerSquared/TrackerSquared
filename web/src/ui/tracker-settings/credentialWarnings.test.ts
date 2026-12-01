import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { successMessage, summariseWarnings } from "./credentialWarnings.ts";
import type { ResponseWarning, ResponseWarningKind } from "../../types/tracker";

const w = (field: string, kind: ResponseWarningKind): ResponseWarning => ({ step: "index", field, kind, message: `${field}: ${kind}` });

describe("summariseWarnings", () => {
    it("shows nothing when every field was read", () => {
        assert.equal(summariseWarnings([]), null);
    });

    it("treats empty values alone as information", () => {
        const s = summariseWarnings([w("seedsize", "null"), w("averageSeedtime", "null")]);
        assert.equal(s?.tone, "info");
        assert.equal(s?.title, "Connected. 2 fields have no value yet.");
        assert.deepEqual(s?.rows.map((r) => r.label), ["no value yet", "no value yet"]);
    });

    it("uses the singular for one field", () => {
        assert.equal(summariseWarnings([w("seedsize", "null")])?.title, "Connected. 1 field has no value yet.");
        assert.equal(summariseWarnings([w("uploads", "missing")])?.title, "Connected, but 1 field couldn't be read.");
    });

    it("warns when any field is missing or unparseable, counting only those", () => {
        const s = summariseWarnings([w("seedsize", "null"), w("uploads", "missing"), w("downloaded", "invalid")]);
        assert.equal(s?.tone, "warning");
        assert.equal(s?.title, "Connected, but 2 fields couldn't be read.");
    });

    it("lists problems before empty values and keeps each message", () => {
        const s = summariseWarnings([w("seedsize", "null"), w("downloaded", "invalid"), w("uploads", "missing")]);
        assert.deepEqual(s?.rows.map((r) => [r.field, r.label]), [
            ["uploads", "not in the response"],
            ["downloaded", "couldn't be parsed"],
            ["seedsize", "no value yet"],
        ]);
        assert.equal(s?.rows[0].message, "uploads: missing");
    });
});

describe("successMessage", () => {
    it("is the plain message without warnings", () => {
        assert.equal(successMessage([]), "The tracker accepted these credentials");
    });

    it("counts unreadable fields", () => {
        assert.equal(successMessage([w("a", "null"), w("b", "missing")]), "The tracker accepted these credentials (2 fields unreadable)");
    });
});
