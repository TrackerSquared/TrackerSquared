import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { newPerks } from "./groupUtils.ts";

describe("newPerks", () => {
    it("returns only perks the old group didn't have", () => {
        const from = [{ type: "inviteForums" }];
        const to = [{ type: "inviteForums" }, { type: "freeleech" }];
        assert.deepEqual(newPerks(from, to), [{ type: "freeleech" }]);
    });

    it("returns nothing when the new group adds no perks", () => {
        assert.deepEqual(newPerks([{ type: "inviteForums" }], [{ type: "inviteForums" }]), []);
    });

    it("treats every perk as new when there was no previous group", () => {
        assert.deepEqual(newPerks(undefined, [{ type: "freeleech" }]), [{ type: "freeleech" }]);
    });

    it("counts a changed count or one-time grant as a new perk", () => {
        assert.deepEqual(newPerks([{ type: "invites", count: 2 }], [{ type: "invites", count: 5 }]), [
            { type: "invites", count: 5 },
        ]);
        assert.deepEqual(newPerks([{ type: "invites" }], [{ type: "invites", one_time: true }]), [
            { type: "invites", one_time: true },
        ]);
    });

    it("treats a missing count or one-time flag the same as unset", () => {
        assert.deepEqual(newPerks([{ type: "invites", one_time: false }], [{ type: "invites" }]), []);
    });

    it("gives the perks a demotion takes away when the groups are swapped", () => {
        const higher = [{ type: "inviteForums" }, { type: "freeleech" }];
        const lower = [{ type: "inviteForums" }];
        assert.deepEqual(newPerks(lower, higher), [{ type: "freeleech" }]);
    });
});
