import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
    formStateToMilestones,
    formStateToUserGroups,
    formStepsToDefs,
    milestoneToFormState,
    stepDefToFormState,
    userGroupToFormState,
} from "./definitionTypes.ts";
import type { CustomMetricDef, Milestone, StepDef, UserGroup } from "../../../types/tracker.ts";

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

const TIB = 1024 ** 4;

const groups: UserGroup[] = [
    { id: "0", name: "Newbie", tier: 0, demotion: { any_of: [{ download: TIB, max_ratio: 0.4 }, { max_ratio: 0.2 }] } },
    {
        name: "Elite",
        tier: 1,
        track: "Main",
        requirements: {
            upload: TIB,
            ratio: 1.05,
            average_seedtime: 864000,
            seeding: 10,
            snatched: 1,
            custom: { monthlyUploads: 5 },
            any_of: [{ uploads: 5 }, { custom: { adoptions: 10 } }],
            all_of: [{ user_group: "Newbie" }],
        },
        demotion: { max_ratio: 0.95, download: TIB },
        unlocks: [{ type: "inviteForums" }],
    },
];

const milestones: Milestone[] = [
    { id: "flag-a", name: "Flag A", requirements: { seedsize: TIB, any_of: [{ seeding: 5 }, { snatched: 10 }] } },
];

describe("formStateToUserGroups", () => {
    it("gives back the groups the form was loaded from, with ids and rules it has no field for", () => {
        assert.deepEqual(asSent(formStateToUserGroups(groups.map(userGroupToFormState))), asSent(groups));
    });

    it("saves an edited or cleared field without touching the other rules", () => {
        const form = userGroupToFormState(groups[1], 1);
        form.requirements.ratio = "2";
        form.requirements.upload = "";
        const expected = asSent({ ...groups[1].requirements, ratio: 2, upload: undefined });
        assert.deepEqual(asSent(formStateToUserGroups([form])![0].requirements), expected);
    });

    it("doesn't give a new group an id", () => {
        const [saved] = formStateToUserGroups([userGroupToFormState({ name: "New", tier: 2 }, 2)])!;
        assert.equal(saved.id, undefined);
    });
});

describe("formStateToMilestones", () => {
    it("gives back the milestones the form was loaded from, with ids and rules it has no field for", () => {
        assert.deepEqual(asSent(formStateToMilestones(milestones.map(milestoneToFormState))), asSent(milestones));
    });
});
