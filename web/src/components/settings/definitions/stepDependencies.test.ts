import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { stepsNeeded, varsUsed } from "./stepDependencies.ts";
import type { StepDef } from "../../../types/tracker.ts";

const step = (name: string, request: Partial<StepDef["request"]> = {}, exports?: Record<string, string>): StepDef => ({
    name,
    request: { path: "/ajax.php", method: "GET", ...request },
    exports,
    response: {},
});

describe("varsUsed", () => {
    it("finds variables in headers, query parameters and the body", () => {
        const s = step("x", {
            headers: { Authorization: "{{ .APIKey }}", "X-User": "{{ .Vars.userId }}" },
            query_params: { id: "{{.Vars.userId}}", page: "{{ .Vars.page }}" },
            body: '{"auth": "{{ .Vars.authKey }}"}',
        });
        assert.deepEqual(varsUsed(s).sort(), ["authKey", "page", "userId"]);
    });

    it("finds none in a step that only uses its credentials", () => {
        assert.deepEqual(varsUsed(step("x", { headers: { Authorization: "Bearer {{ .APIKey }}" } })), []);
    });
});

describe("stepsNeeded", () => {
    // Like Aither: two steps that don't share anything.
    const independent = [step("user"), step("freeleech")];
    // Like RED: the first step exports the user id the other two send.
    const chained = [
        step("index", {}, { userId: "response.id" }),
        step("user", { query_params: { id: "{{ .Vars.userId }}" } }),
        step("torrents", { query_params: { userid: "{{ .Vars.userId }}" } }),
    ];

    it("runs a step on its own when it uses no variables", () => {
        assert.deepEqual(stepsNeeded(independent, 1), { indices: [1] });
    });

    it("runs the step exporting a variable first", () => {
        assert.deepEqual(stepsNeeded(chained, 2), { indices: [0, 2] });
    });

    it("follows what the exporting step needs in turn", () => {
        const deeper = [
            step("index", {}, { userId: "response.id" }),
            step("user", { query_params: { id: "{{ .Vars.userId }}" } }, { authKey: "response.auth" }),
            step("bonus", { body: "{{ .Vars.authKey }}" }),
        ];
        assert.deepEqual(stepsNeeded(deeper, 2), { indices: [0, 1, 2] });
    });

    it("uses the nearest earlier step when several export the variable", () => {
        const twice = [step("a", {}, { id: "a.id" }), step("b", {}, { id: "b.id" }), step("c", { query_params: { id: "{{ .Vars.id }}" } })];
        assert.deepEqual(stepsNeeded(twice, 2), { indices: [1, 2] });
    });

    it("says which variable no earlier step exports", () => {
        const later = [step("user", { query_params: { id: "{{ .Vars.userId }}" } }), step("index", {}, { userId: "response.id" })];
        assert.deepEqual(stepsNeeded(later, 0), { error: "Step 'user' uses .Vars.userId, but no step before it exports userId." });
    });
});
