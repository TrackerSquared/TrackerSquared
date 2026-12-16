import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeTargetProgress } from "./targetEvaluation.ts";
import type { GroupProgression, TargetProgression, Tracker, TrackerStats } from "../types/tracker.ts";

const group = (name: string, tier: number, track: string, upload: number): GroupProgression => ({
    name,
    tier,
    track,
    requirements: { upload },
    remaining: {},
    is_met: false,
});

const unlockTarget = (groups: GroupProgression[]): TargetProgression => ({
    id: 1,
    tracker_slug: "t",
    target_type: "unlock",
    target_ref: "inviteForums",
    is_completed: false,
    created_at: new Date(0),
    group_progression: groups,
});

const stats = (upload: number) =>
    ({ start: new Date(0), end: new Date(0), current: { upload }, previous: {}, delta: {} }) as unknown as TrackerStats;

// With 100 uploaded: the low tier needs 400 (25%), the high tier needs 200 (50%).
const lowTier = group("Low", 2, "Seedsize", 400);
const highTier = group("High", 4, "Upload", 200);

describe("computeTargetProgress for an unlock", () => {
    it("measures against the group closest to done, not the first listed", () => {
        const progress = computeTargetProgress(unlockTarget([lowTier, highTier]), undefined, stats(100));
        assert.equal(progress.group?.name, "High");
        assert.equal(progress.progressPct, 50);
    });

    it("picks the same group whatever order the server lists them in", () => {
        const forward = computeTargetProgress(unlockTarget([lowTier, highTier]), undefined, stats(100));
        const reversed = computeTargetProgress(unlockTarget([highTier, lowTier]), undefined, stats(100));
        assert.equal(forward.group?.name, reversed.group?.name);
        assert.equal(forward.progressPct, reversed.progressPct);
    });

    it("keeps the server's order between groups equally close", () => {
        const a = group("A", 3, "One", 200);
        const b = group("B", 3, "Two", 200);
        assert.equal(computeTargetProgress(unlockTarget([a, b]), undefined, stats(100)).group?.name, "A");
        assert.equal(computeTargetProgress(unlockTarget([b, a]), undefined, stats(100)).group?.name, "B");
    });

    it("prefers a group the server reports as met", () => {
        const met = { ...lowTier, is_met: true };
        const progress = computeTargetProgress(unlockTarget([highTier, met]), undefined, stats(100));
        assert.equal(progress.group?.name, "Low");
    });

    it("has no group when the server lists none", () => {
        const progress = computeTargetProgress(unlockTarget([]), undefined, stats(100));
        assert.equal(progress.group, undefined);
        assert.equal(progress.progressPct, 0);
    });
});

describe("computeTargetProgress with the server's remaining requirements", () => {
    it("treats a requirement the server still lists as unmet, even when local stats reach it", () => {
        const g = { ...group("G", 3, "Upload", 100), remaining: { upload: 10 } };
        const progress = computeTargetProgress(unlockTarget([g]), undefined, stats(100));
        const upload = progress.criteriaItems.find((i) => i.key === "upload");
        assert.equal(upload?.isMet, false);
        assert.equal(upload?.diffText, "10 B needed");
        assert.equal(progress.isAllMet, false);
    });

    it("treats a requirement left out of remaining as met once local stats reach it", () => {
        const g = { ...group("G", 3, "Upload", 100), remaining: {} };
        const upload = computeTargetProgress(unlockTarget([g]), undefined, stats(100)).criteriaItems.find((i) => i.key === "upload");
        assert.equal(upload?.isMet, true);
    });
});

describe("computeTargetProgress with custom metric requirements", () => {
    const customGroup = (custom: Record<string, number>, remaining: Record<string, number> = {}): GroupProgression => ({
        name: "C",
        tier: 1,
        track: "Main",
        requirements: { custom },
        remaining: { custom: remaining },
        is_met: false,
    });
    const tracker = (types: Record<string, string>) => ({ definition: { slug: "t", name: "T", custom_metrics: types } }) as unknown as Tracker;

    it("counts a custom requirement the tracker already meets as met", () => {
        const progress = computeTargetProgress(unlockTarget([customGroup({ adoptions: 50 })]), undefined, stats(0), "binary", { adoptions: 60 });
        const item = progress.criteriaItems.find((i) => i.key === "custom_adoptions");
        assert.equal(item?.isMet, true);
        assert.equal(item?.currentText, "60");
        assert.equal(item?.progressPct, 100);
    });

    it("shows a custom requirement's progress from the current value", () => {
        const progress = computeTargetProgress(unlockTarget([customGroup({ adoptions: 50 }, { adoptions: 25 })]), undefined, stats(0), "binary", { adoptions: 25 });
        const item = progress.criteriaItems.find((i) => i.key === "custom_adoptions");
        assert.equal(item?.isMet, false);
        assert.equal(item?.progressPct, 50);
        assert.equal(item?.diffText, "25 needed");
    });

    it("says when a custom metric hasn't been reported", () => {
        const progress = computeTargetProgress(unlockTarget([customGroup({ adoptions: 50 }, { adoptions: 50 })]), undefined, stats(0), "binary", {});
        const item = progress.criteriaItems.find((i) => i.key === "custom_adoptions");
        assert.equal(item?.isMet, false);
        assert.equal(item?.currentText, "Not reported yet");
    });

    it("formats a bytes custom metric as a size", () => {
        const progress = computeTargetProgress(
            unlockTarget([customGroup({ seedVolume: 2048 }, { seedVolume: 1024 })]),
            tracker({ seedVolume: "bytes" }),
            stats(0),
            "binary",
            { seedVolume: 1024 },
        );
        const item = progress.criteriaItems.find((i) => i.key === "custom_seedVolume");
        assert.equal(item?.label, "Seed Volume");
        assert.equal(item?.requiredText, "2.00 KiB");
        assert.equal(item?.currentText, "1.00 KiB");
    });

    it("gives no forecast while a custom requirement is unmet, even when upload has an estimate", () => {
        const g: GroupProgression = {
            ...customGroup({ adoptions: 50 }, { adoptions: 10 }),
            requirements: { upload: 200, custom: { adoptions: 50 } },
            remaining: { upload: 100, custom: { adoptions: 10 } },
        };
        const s = {
            start: new Date(0),
            end: new Date(10 * 86400 * 1000),
            current: { upload: 100 },
            previous: {},
            delta: { upload: 100 },
        } as unknown as TrackerStats;
        const progress = computeTargetProgress(unlockTarget([g]), undefined, s, "binary", { adoptions: 40 });
        assert.equal(progress.etaText, null);
        assert.equal(progress.forecastType, null);
        assert.deepEqual(progress.noForecastItems.map((i) => i.key), ["custom_adoptions"]);
    });
});
