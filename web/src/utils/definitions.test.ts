import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { apiReadsJoinDate, formToTrackerEvents, supportsApiSync, trackerEventsToForm } from "./definitions.ts";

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

describe("tracker events in the definition editor", () => {
    const aither = {
        freeleech: {
            active: { path: "is_global_free_leech" },
            ends_at: { path: "global_free_leech_until", format: "1/2/2006 3:04 PM MST", location: "America/New_York" },
        },
    };

    it("round-trips every field", () => {
        assert.deepEqual(formToTrackerEvents(trackerEventsToForm(aither), "user"), aither);
    });

    it("round-trips an end time path on its own", () => {
        const ab = { freeleech: { ends_at: { path: "freeleech.expiry" } } };
        assert.deepEqual(formToTrackerEvents(trackerEventsToForm(ab), "index"), ab);
    });

    it("keeps site and personal freeleech apart", () => {
        const both = {
            freeleech: { ends_at: { path: "site_until" } },
            personal_freeleech: { ends_at: { path: "personal_until" } },
        };
        assert.deepEqual(formToTrackerEvents(trackerEventsToForm(both), "user"), both);
    });

    it("enables only the kinds the step reads", () => {
        const form = trackerEventsToForm(aither);
        assert.equal(form.freeleech.enabled, true);
        assert.deepEqual(form.personal_freeleech, { enabled: false, activePath: "", endsAtPath: "", format: "", location: "" });
    });

    it("sends nothing when no kind is enabled", () => {
        assert.equal(formToTrackerEvents(trackerEventsToForm(undefined), "user"), undefined);
    });

    it("leaves out a disabled kind even with its fields filled in", () => {
        const form = trackerEventsToForm(aither);
        form.freeleech.enabled = false;
        assert.equal(formToTrackerEvents(form, "user"), undefined);
    });

    it("trims fields and leaves out the empty ones", () => {
        const form = trackerEventsToForm(undefined);
        form.freeleech = { enabled: true, activePath: "  ", endsAtPath: " until ", format: "", location: " UTC " };
        assert.deepEqual(formToTrackerEvents(form, "user"), { freeleech: { ends_at: { path: "until", location: "UTC" } } });
    });

    it("refuses an enabled kind with no end time path, naming the step", () => {
        const form = trackerEventsToForm(undefined);
        form.personal_freeleech = { enabled: true, activePath: "", endsAtPath: " ", format: "", location: "" };
        assert.throws(() => formToTrackerEvents(form, "profile"), /profile.*personal freeleech.*end time path/);
    });
});
