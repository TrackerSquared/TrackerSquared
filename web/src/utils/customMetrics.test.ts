import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { customMetricDefs, customMetricLabel } from "./customMetrics.ts";
import type { Definition } from "../types/tracker.ts";

describe("customMetricDefs", () => {
    it("returns the metrics the definition declares", () => {
        const def: Definition = {
            slug: "t",
            name: "T",
            custom_metrics: { adoptions: { type: "int", name: "Adoptions", icon: "heart" } },
        };
        assert.deepEqual(customMetricDefs(def), { adoptions: { type: "int", name: "Adoptions", icon: "heart" } });
    });

    it("ignores metrics a step reads without declaring them", () => {
        const def: Definition = {
            slug: "t",
            name: "T",
            custom_metrics: { adoptions: { type: "int" } },
            steps: [{ name: "stats", request: { path: "/api/user" }, response: { custom: [{ key: "undeclared", type: "int", path: "x" }] } }],
        };
        assert.deepEqual(Object.keys(customMetricDefs(def)), ["adoptions"]);
    });

    it("is empty without a definition or declarations", () => {
        assert.deepEqual(customMetricDefs(undefined), {});
        assert.deepEqual(customMetricDefs({ slug: "t", name: "T" }), {});
    });
});

describe("customMetricLabel", () => {
    it("uses the name the definition gives", () => {
        assert.equal(customMetricLabel("hnrCount", { type: "int", name: "HnR Count" }), "HnR Count");
    });

    it("makes a label from the key when there is no name", () => {
        assert.equal(customMetricLabel("titlesUploaded", { type: "int" }), "Titles Uploaded");
        assert.equal(customMetricLabel("titles_uploaded", undefined), "Titles Uploaded");
    });
});
