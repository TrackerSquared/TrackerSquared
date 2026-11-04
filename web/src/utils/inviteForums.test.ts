import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { gateState, unlockOptions } from "./inviteForums.ts";

const powerUser = { name: "Power User", tier: 3, requirements: { upload: 100 } };
const elite = { name: "Elite", tier: 5, requirements: { upload: 500 } };
const donor = { name: "Donor", tier: 3, track: "donor", requirements: {} };
const veteran = { name: "Veteran", requirements: { account_age: 3600 } };

describe("unlockOptions", () => {
    it("lists classes lowest tier first, then milestones, without progress for non-members", () => {
        const options = unlockOptions({ invite_groups: [elite, powerUser, donor], invite_milestones: [veteran] });
        assert.deepEqual(
            options.map((o) => [o.kind, o.name]),
            [
                ["class", "Donor"],
                ["class", "Power User"],
                ["class", "Elite"],
                ["milestone", "Veteran"],
            ]
        );
        assert.ok(options.every((o) => o.progress === null && !o.isMet));
        assert.equal(options[0].track, "donor");
    });

    it("uses your progress when it's there", () => {
        const options = unlockOptions({
            invite_groups: [powerUser],
            invite_progression: {
                groups: [{ ...powerUser, remaining: { upload: 40 }, is_met: false, failed_to_check: ["seedsize"], is_eligible: false }],
                milestones: [{ ...veteran, remaining: {}, is_met: true }],
            },
        });
        assert.deepEqual(options[0].progress, { remaining: { upload: 40 }, failed: ["seedsize"] });
        assert.equal(options[0].isMet, false);
        assert.deepEqual(options[1], {
            kind: "milestone",
            name: "Veteran",
            requirements: { account_age: 3600 },
            progress: { remaining: {}, failed: [] },
            isMet: true,
            isEligible: false,
        });
    });

    it("marks a class waiting for promotion", () => {
        const options = unlockOptions({
            invite_groups: [powerUser],
            invite_progression: { groups: [{ ...powerUser, remaining: {}, is_met: false, is_eligible: true }], milestones: [] },
        });
        assert.equal(options[0].isEligible, true);
    });

    it("is empty when nothing unlocks the invite forums", () => {
        assert.deepEqual(unlockOptions({ invite_groups: [] }), []);
    });
});

describe("gateState", () => {
    it("is a preview for trackers you're not in, whatever the access flag says", () => {
        assert.equal(gateState({ is_member: false, has_invite_forums: false }), "preview");
        assert.equal(gateState({ is_member: false, has_invite_forums: true }), "preview");
    });

    it("is locked or unlocked for members", () => {
        assert.equal(gateState({ is_member: true, has_invite_forums: false }), "locked");
        assert.equal(gateState({ is_member: true, has_invite_forums: true }), "unlocked");
    });
});
