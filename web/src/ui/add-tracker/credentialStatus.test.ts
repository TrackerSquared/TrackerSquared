import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { CredentialStatus } from "../../types/prowlarr.ts";
import { credentialStatusNote } from "./credentialStatus.ts";

describe("credentialStatusNote", () => {
    it("says nothing when the key was saved or isn't needed", () => {
        assert.equal(credentialStatusNote("saved"), null);
        assert.equal(credentialStatusNote("not_needed"), null);
    });

    it("explains every other outcome, each in its own words", () => {
        const others: CredentialStatus[] = ["missing", "rejected", "unreachable", "unexpected", "failed"];
        const notes = others.map((status) => credentialStatusNote(status));
        for (const note of notes) assert.ok(note);
        assert.equal(new Set(notes).size, others.length);
    });
});
