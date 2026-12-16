import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { joinPhrase, joinSourceName, joinSummary, takesSource } from "./join.ts";
import type { TrackerJoin } from "../types/tracker.ts";

const names: Record<string, string> = { red: "RED" };
const nameOf = (slug: string) => names[slug] ?? slug;
const join = (j: Partial<TrackerJoin>): TrackerJoin => ({ method: null, from: null, note: null, ...j });

describe("takesSource", () => {
    it("is only true for invite and recruitment", () => {
        assert.deepEqual(
            (["invite", "recruitment", "interview", "open_signup", "other", null, ""] as const).map(takesSource),
            [true, true, false, false, false, false, false]
        );
    });
});

describe("joinSourceName", () => {
    const trackers = [{ slug: "red", name: "My RED" }];
    const definitions = [
        { slug: "red", name: "Redacted" },
        { slug: "ops", name: "Orpheus" },
    ];

    it("prefers the user's own tracker name", () => {
        assert.equal(joinSourceName("red", trackers, definitions), "My RED");
    });

    it("falls back to the definition, then the slug", () => {
        assert.equal(joinSourceName("ops", trackers, definitions), "Orpheus");
        assert.equal(joinSourceName("long-dead", trackers, definitions), "long-dead");
    });
});

describe("joinPhrase", () => {
    it("is null when the join isn't known", () => {
        assert.equal(joinPhrase(join({}), nameOf), null);
        assert.equal(joinPhrase(undefined, nameOf), null);
        assert.equal(joinPhrase(join({ note: "a note" }), nameOf), null);
    });

    it("names the source of an invite or recruitment", () => {
        assert.equal(joinPhrase(join({ method: "invite", from: "red" }), nameOf), "via RED invite");
        assert.equal(joinPhrase(join({ method: "recruitment", from: "red" }), nameOf), "via RED recruitment");
        assert.equal(joinPhrase(join({ method: "invite", from: "gone" }), nameOf), "via gone invite");
    });

    it("reads without a source", () => {
        assert.equal(joinPhrase(join({ method: "invite" }), nameOf), "via an invite");
        assert.equal(joinPhrase(join({ method: "recruitment" }), nameOf), "via recruitment");
        assert.equal(joinPhrase(join({ method: "interview" }), nameOf), "via interview");
        assert.equal(joinPhrase(join({ method: "open_signup" }), nameOf), "via open signup");
    });

    it("uses the note to say what an other was", () => {
        assert.equal(joinPhrase(join({ method: "other", note: "seedbox promotion" }), nameOf), "via seedbox promotion");
        assert.equal(joinPhrase(join({ method: "other" }), nameOf), null);
    });
});

describe("joinSummary", () => {
    it("labels the method, with its source when there is one", () => {
        assert.equal(joinSummary(join({ method: "invite", from: "red" }), nameOf), "Invite from RED");
        assert.equal(joinSummary(join({ method: "open_signup" }), nameOf), "Open signup");
        assert.equal(joinSummary(join({}), nameOf), null);
    });

    it("shows an other's note in place of the label", () => {
        assert.equal(joinSummary(join({ method: "other", note: "Seedbox promotion" }), nameOf), "Seedbox promotion");
        assert.equal(joinSummary(join({ method: "other" }), nameOf), "Other");
    });
});
