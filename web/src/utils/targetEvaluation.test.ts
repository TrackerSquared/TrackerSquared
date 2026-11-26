import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeTargetProgress } from "./targetEvaluation.ts";
import type { GroupProgression, TargetProgression, TrackerStats } from "../types/tracker.ts";

const group = (name: string, tier: number, track: string, upload: number): GroupProgression => ({
    name,
    tier,
    track,
    requirements: { upload },
    progression: {},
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
