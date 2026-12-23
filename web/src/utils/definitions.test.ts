import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    apiReadsJoinDate,
    customMetricsToForm,
    formToCustomMetrics,
    formToStepCustomFields,
    formToTrackerEvents,
    stepCustomFieldsToForm,
    supportsApiSync,
    trackerEventsToForm,
} from "./definitions.ts";
import type { CustomMetricDef } from "../types/tracker.ts";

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

    it("round-trips an active flag path on its own", () => {
        const flagOnly = { freeleech: { active: { path: "freeleech" } } };
        assert.deepEqual(formToTrackerEvents(trackerEventsToForm(flagOnly), "caps"), flagOnly);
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

    it("refuses an enabled kind with neither path, naming the step", () => {
        const form = trackerEventsToForm(undefined);
        form.personal_freeleech = { enabled: true, activePath: "", endsAtPath: " ", format: "", location: "" };
        assert.throws(() => formToTrackerEvents(form, "profile"), /profile.*personal freeleech.*end time path/);
    });

    it("refuses a time format or zone with no end time path", () => {
        for (const extra of [{ format: "2006-01-02" }, { location: "UTC" }]) {
            const form = trackerEventsToForm(undefined);
            form.freeleech = { enabled: true, activePath: "on", endsAtPath: "", format: "", location: "", ...extra };
            assert.throws(() => formToTrackerEvents(form, "caps"), /caps.*site freeleech.*needs an end time path/);
        }
    });
});

describe("custom metric declarations in the editor", () => {
    const declared: Record<string, CustomMetricDef> = {
        adoptions: { type: "int", name: "Adoptions", icon: "heart" },
        // Only the userscript reports this one; no step reads it.
        monthlyUploads: { type: "int", name: "Monthly Uploads", icon: "calendar-days" },
        karma: { type: "float" },
    };

    it("saves what it loaded, including metrics no step reads", () => {
        assert.deepEqual(formToCustomMetrics(customMetricsToForm(declared)), declared);
    });

    it("saves nothing when no metrics are declared", () => {
        assert.equal(formToCustomMetrics(customMetricsToForm(undefined)), undefined);
    });

    it("trims the key and name, and leaves out an empty name or icon", () => {
        const form = [{ id: "a", key: " hnrCount ", name: "  ", type: "int" as const, icon: "" }];
        assert.deepEqual(formToCustomMetrics(form), { hnrCount: { type: "int" } });
    });

    it("rejects a metric with no key", () => {
        assert.throws(() => formToCustomMetrics([{ id: "a", key: " ", name: "Thing", type: "int", icon: "" }]), /needs a key/);
    });

    it("rejects a key declared twice", () => {
        const row = { name: "", type: "int" as const, icon: "" };
        assert.throws(
            () => formToCustomMetrics([{ ...row, id: "a", key: "karma" }, { ...row, id: "b", key: "karma " }]),
            /more than once/,
        );
    });
});

describe("custom metrics a step reads", () => {
    const declared: Record<string, CustomMetricDef> = { adoptions: { type: "int" }, seedVolume: { type: "bytes" } };

    it("saves what it loaded, with the declared type", () => {
        const fields = [
            { key: "adoptions", type: "int", path: "response.Adoptions" },
            { key: "seedVolume", type: "bytes", path: ["a.size", "b.size"] },
        ];
        assert.deepEqual(formToStepCustomFields(stepCustomFieldsToForm(fields), declared, "stats"), fields);
    });

    it("takes the type from the declaration", () => {
        const got = formToStepCustomFields([{ id: "a", key: "seedVolume", path: "size" }], declared, "stats");
        assert.deepEqual(got, [{ key: "seedVolume", type: "bytes", path: "size" }]);
    });

    it("saves nothing when the step reads no custom metrics", () => {
        assert.equal(formToStepCustomFields([], declared, "stats"), undefined);
    });

    it("rejects a row with no metric chosen", () => {
        assert.throws(() => formToStepCustomFields([{ id: "a", key: "", path: "x" }], declared, "stats"), /Step 'stats': choose a custom metric/);
    });

    it("rejects a metric that isn't declared", () => {
        assert.throws(() => formToStepCustomFields([{ id: "a", key: "renamed", path: "x" }], declared, "stats"), /'renamed' isn't declared/);
    });

    it("rejects a row with no path", () => {
        assert.throws(() => formToStepCustomFields([{ id: "a", key: "adoptions", path: "  " }], declared, "stats"), /needs a JSON path/);
    });
});
