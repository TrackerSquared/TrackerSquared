import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formStepsToDefs, stepDefToFormState } from "./definitionTypes.ts";
import type { CustomMetricDef, StepDef } from "../../../types/tracker.ts";

// As the server receives it: undefined fields are left out of the JSON.
const asSent = (value: unknown) => JSON.parse(JSON.stringify(value));

const customMetrics: Record<string, CustomMetricDef> = { monthlyUploads: { type: "int" } };

// Two steps like a built-in definition: the first exports an id the second sends.
const steps: StepDef[] = [
    {
        name: "index",
        request: { path: "/ajax.php", method: "GET", query_params: { action: "index" }, headers: { Authorization: "{{ .APIKey }}" } },
        exports: { userId: "response.id" },
        response: {
            uploaded: { path: "response.userstats.uploaded" },
            downloaded: { path: ["response.userstats.downloaded", "response.userstats.extra"] },
            user_group: { path: "response.userstats.class" },
        },
    },
    {
        name: "user",
        request: { path: "/ajax.php", method: "POST", query_params: { action: "user", id: "{{ .Vars.userId }}" }, body: "{}" },
        response: {
            seeding: { path: "response.seeding" },
            custom: [{ key: "monthlyUploads", type: "int", path: "response.monthly" }],
            tracker_events: { freeleech: { active: { path: "fl.on" }, ends_at: { path: "fl.until", format: "2006-01-02", location: "UTC" } } },
        },
    },
];

describe("formStepsToDefs", () => {
    it("gives back the steps the form was loaded from", () => {
        const form = steps.map((step, i) => stepDefToFormState(step, i));
        assert.deepEqual(asSent(formStepsToDefs(form, customMetrics)), asSent(steps));
    });

    it("drops blank rows and names an unnamed step by its position", () => {
        const form = stepDefToFormState({ name: "", request: { path: " /api/user ", method: "GET" }, response: {} }, 0);
        form.name = "";
        form.reqHeaders = [{ key: " ", value: "x" }];
        form.reqQueryParams = [{ key: "", value: "" }];
        form.exports = [{ key: "  ", value: "a.b" }];
        form.response.uploaded = { path: "  " };

        assert.deepEqual(asSent(formStepsToDefs([form], undefined)), [
            { name: "step_1", request: { path: "/api/user", method: "GET" }, response: {} },
        ]);
    });

    it("throws, naming the step, when a custom metric isn't declared", () => {
        const form = stepDefToFormState(steps[1], 1);
        assert.throws(() => formStepsToDefs([form], undefined), /Step 'user'.*monthlyUploads/);
    });
});
