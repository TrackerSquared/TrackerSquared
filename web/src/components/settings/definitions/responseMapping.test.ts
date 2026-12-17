import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyMapping, formatExtracted, optionsByPath, readResult, removeMapping, targetOptions } from "./responseMapping.ts";
import { stepDefToFormState, type StepFormState } from "./definitionTypes.ts";
import type { CustomMetricDefFormItem } from "../../../utils/definitions.ts";

const customMetrics: CustomMetricDefFormItem[] = [
    { id: "a", key: "monthlyUploads", name: "Monthly Uploads", type: "int", icon: "" },
    { id: "b", key: "hnr", name: "", type: "int", icon: "" },
];

function step(): StepFormState {
    return stepDefToFormState(
        {
            name: "user",
            request: { path: "/api/user", method: "GET" },
            exports: { userId: "id" },
            response: {
                uploaded: { path: "up" },
                user_group: { path: "group" },
                custom: [{ key: "monthlyUploads", type: "int", path: "month" }],
            },
        },
        0,
    );
}

// Applies a mapping the way the editor does, by merging the patch into the step.
const mapped = (s: StepFormState, ...args: Parameters<typeof applyMapping> extends [StepFormState, ...infer R] ? R : never) => ({
    ...s,
    ...applyMapping(s, ...args),
});

describe("targetOptions", () => {
    it("lists fields, declared custom metrics, both parts of each event and the step's exports", () => {
        const options = targetOptions(step(), customMetrics);
        const labels = options.map((o) => o.label);
        assert.ok(labels.includes("Uploaded"));
        assert.ok(labels.includes("Monthly Uploads"));
        assert.ok(labels.includes("hnr"), "a metric with no name goes by its key");
        assert.ok(labels.includes("Site freeleech: ends at"));
        assert.ok(labels.includes("Export userId"));
        assert.equal(labels.at(-1), "New export");
    });

    it("says which fields the server sums", () => {
        const options = targetOptions(step(), customMetrics);
        assert.equal(options.find((o) => o.label === "Uploaded")?.summable, true);
        assert.equal(options.find((o) => o.label === "User Group")?.summable, false);
    });
});

describe("applyMapping", () => {
    it("replaces a field's path", () => {
        assert.equal(mapped(step(), { kind: "field", key: "uploaded" }, "stats.up").response.uploaded.path, "stats.up");
    });

    it("adds to a summed field's paths", () => {
        assert.equal(mapped(step(), { kind: "field", key: "uploaded" }, "stats.extra", "add").response.uploaded.path, "up, stats.extra");
    });

    it("fills a field with no path when adding", () => {
        assert.equal(mapped(step(), { kind: "field", key: "downloaded" }, "down", "add").response.downloaded.path, "down");
    });

    it("updates the step's row for a custom metric, or adds one", () => {
        const s = mapped(step(), { kind: "custom", metricKey: "monthlyUploads" }, "stats.month");
        assert.deepEqual(s.response.custom.map((c) => [c.key, c.path]), [["monthlyUploads", "stats.month"]]);
        const t = mapped(s, { kind: "custom", metricKey: "hnr" }, "stats.hnr");
        assert.deepEqual(t.response.custom.map((c) => [c.key, c.path]), [["monthlyUploads", "stats.month"], ["hnr", "stats.hnr"]]);
    });

    it("turns an event on when one of its paths is set", () => {
        const s = mapped(step(), { kind: "event", eventKind: "freeleech", part: "endsAt" }, "fl.until");
        assert.equal(s.response.tracker_events.freeleech.enabled, true);
        assert.equal(s.response.tracker_events.freeleech.endsAtPath, "fl.until");
    });

    it("names a new export after the key it reads, clear of the others", () => {
        const s = mapped(step(), { kind: "newExport" }, "response.userId");
        assert.deepEqual(s.exports.at(-1), { key: "userId2", value: "response.userId" });
        const t = mapped(step(), { kind: "newExport" }, "torrents.0.size\\.bytes");
        assert.equal(t.exports.at(-1)?.key, "value");
    });

    it("leaves the step it was given alone", () => {
        const s = step();
        applyMapping(s, { kind: "field", key: "uploaded" }, "x");
        assert.equal(s.response.uploaded.path, "up");
    });
});

describe("optionsByPath", () => {
    it("lists what reads each path", () => {
        const s = mapped(step(), { kind: "field", key: "downloaded" }, "up");
        const labels = (path: string) => optionsByPath(s, customMetrics).get(path)?.map((o) => o.label);
        assert.deepEqual(labels("up"), ["Uploaded", "Downloaded"]);
        assert.deepEqual(labels("id"), ["Export userId"]);
        assert.deepEqual(labels("month"), ["Monthly Uploads"]);
    });
});

// Removes a mapping the way the editor does, by merging the patch into the step.
const unmapped = (s: StepFormState, ...args: Parameters<typeof removeMapping> extends [StepFormState, ...infer R] ? R : never) => ({
    ...s,
    ...removeMapping(s, ...args),
});

describe("removeMapping", () => {
    it("removes only that path from a field", () => {
        const s = mapped(step(), { kind: "field", key: "uploaded" }, "extra", "add");
        assert.equal(unmapped(s, { kind: "field", key: "uploaded" }, "up").response.uploaded.path, "extra");
        assert.equal(unmapped(step(), { kind: "field", key: "uploaded" }, "up").response.uploaded.path, "");
    });

    it("drops a custom metric row left with no path", () => {
        assert.deepEqual(unmapped(step(), { kind: "custom", metricKey: "monthlyUploads" }, "month").response.custom, []);
        const s = mapped(step(), { kind: "custom", metricKey: "monthlyUploads" }, "other", "add");
        assert.equal(unmapped(s, { kind: "custom", metricKey: "monthlyUploads" }, "month").response.custom[0].path, "other");
    });

    it("switches an event off once neither of its paths is set", () => {
        let s = mapped(step(), { kind: "event", eventKind: "freeleech", part: "endsAt" }, "fl.until");
        s = mapped(s, { kind: "event", eventKind: "freeleech", part: "active" }, "fl.on");
        s = unmapped(s, { kind: "event", eventKind: "freeleech", part: "endsAt" }, "fl.until");
        assert.equal(s.response.tracker_events.freeleech.enabled, true);
        s = unmapped(s, { kind: "event", eventKind: "freeleech", part: "active" }, "fl.on");
        assert.equal(s.response.tracker_events.freeleech.enabled, false);
    });

    it("removes an export that read the path", () => {
        assert.deepEqual(unmapped(step(), { kind: "export", name: "userId" }, "id").exports, []);
    });
});

describe("formatExtracted", () => {
    it("shows sizes, seed time and plain values as the app does", () => {
        assert.equal(formatExtracted("uploaded", 1024 ** 4), "1TiB");
        assert.equal(formatExtracted("average_seedtime", 90061), "1d 1h 1m 1s");
        assert.equal(formatExtracted("user_group", "Power User"), "Power User");
        assert.equal(formatExtracted("bonus_points", 12.5), "12.5");
    });
});

describe("readResult", () => {
    const option = (label: string) => {
        const found = targetOptions(step(), customMetrics).find((o) => o.label === label);
        assert.ok(found, label);
        return found;
    };

    it("shows what the server read", () => {
        const processed = { extracted: { uploaded: 1024, custom: { monthlyUploads: 3 } }, exports: { userId: "7" }, warnings: [] };
        assert.deepEqual(readResult(option("Uploaded"), processed, customMetrics), { ok: true, text: "1KiB" });
        assert.deepEqual(readResult(option("Monthly Uploads"), processed, customMetrics), { ok: true, text: "3" });
        assert.deepEqual(readResult(option("Export userId"), processed, customMetrics), { ok: true, text: "7" });
    });

    it("shows the server's warning, matched by its own field name", () => {
        const processed = {
            extracted: {},
            warnings: [
                { step: "user", field: "userGroup", kind: "null" as const, message: "null field at group" },
                { step: "user", field: "custom.monthlyUploads", kind: "invalid" as const, message: "failed to parse int" },
            ],
        };
        assert.deepEqual(readResult(option("User Group"), processed, customMetrics), { ok: false, text: "The response has null here" });
        assert.deepEqual(readResult(option("Monthly Uploads"), processed, customMetrics), { ok: false, text: "failed to parse int" });
    });

    it("is empty for an option that reads nothing", () => {
        assert.equal(readResult(option("Downloaded"), { warnings: [] }, customMetrics), null);
    });
});
