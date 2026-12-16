import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeTargetProgress } from "./targetEvaluation.ts";
import type { CustomMetricDef, GroupProgression, TargetProgression, Tracker, TrackerStats } from "../types/tracker.ts";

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
    const tracker = (defs: Record<string, CustomMetricDef>) => ({ definition: { slug: "t", name: "T", custom_metrics: defs } }) as unknown as Tracker;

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
            tracker({ seedVolume: { type: "bytes" } }),
            stats(0),
            "binary",
            { seedVolume: 1024 },
        );
        const item = progress.criteriaItems.find((i) => i.key === "custom_seedVolume");
        assert.equal(item?.label, "Seed Volume");
        assert.equal(item?.requiredText, "2.00 KiB");
        assert.equal(item?.currentText, "1.00 KiB");
    });

    it("labels a custom requirement with the name the definition gives it", () => {
        const progress = computeTargetProgress(
            unlockTarget([customGroup({ adoptions: 50 }, { adoptions: 40 })]),
            tracker({ adoptions: { type: "int", name: "Adopted Torrents", icon: "heart" } }),
            stats(0),
            "binary",
            { adoptions: 10 },
        );
        const item = progress.criteriaItems.find((i) => i.key === "custom_adoptions");
        assert.equal(item?.label, "Adopted Torrents");
    });

    it("carries a custom requirement's icon from the definition", () => {
        const withIcon = computeTargetProgress(
            unlockTarget([customGroup({ adoptions: 50 }, { adoptions: 40 })]),
            tracker({ adoptions: { type: "int", icon: "heart" } }),
            stats(0),
            "binary",
            { adoptions: 10 },
        );
        assert.equal(withIcon.criteriaItems.find((i) => i.key === "custom_adoptions")?.icon, "heart");

        const withoutIcon = computeTargetProgress(
            unlockTarget([customGroup({ adoptions: 50 }, { adoptions: 40 })]),
            tracker({ adoptions: { type: "int" } }),
            stats(0),
            "binary",
            { adoptions: 10 },
        );
        assert.equal(withoutIcon.criteriaItems.find((i) => i.key === "custom_adoptions")?.icon, undefined);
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

describe("computeTargetProgress with an any_of", () => {
    // Needs ratio 1 and either 5 uploads or 10 adoptions, like Anthelion's Power User.
    const anyOfGroup = (remaining: GroupProgression["remaining"]): GroupProgression => ({
        name: "Power User",
        tier: 2,
        track: "",
        requirements: { ratio: 1, any_of: [{ uploads: 5 }, { custom: { adoptions: 10 } }] },
        remaining,
        is_met: false,
    });
    const statsWith = (current: Record<string, number>) =>
        ({ start: new Date(0), end: new Date(0), current, previous: {}, delta: {} }) as unknown as TrackerStats;
    const target = (g: GroupProgression): TargetProgression => ({ ...unlockTarget([g]), target_type: "user_group", target_ref: g.name });

    it("lists each alternative with its own requirements", () => {
        const progress = computeTargetProgress(
            target(anyOfGroup({ any_of: [{ uploads: 3 }, { custom: { adoptions: 7 } }] })),
            undefined,
            statsWith({ upload: 1, download: 1, uploads: 2 }),
            "binary",
            { adoptions: 3 },
        );
        assert.deepEqual(progress.criteriaItems.map((i) => i.key), ["ratio"]);
        assert.deepEqual(progress.anyOf?.alternatives.map((a) => a.items.map((i) => i.key)), [["uploads"], ["custom_adoptions"]]);
        assert.equal(progress.anyOf?.isMet, false);
    });

    it("counts the any_of as one criterion, as far along as its closest alternative", () => {
        const progress = computeTargetProgress(
            target(anyOfGroup({ any_of: [{ uploads: 4 }, { custom: { adoptions: 5 } }] })),
            undefined,
            statsWith({ upload: 1, download: 1, uploads: 1 }),
            "binary",
            { adoptions: 5 },
        );
        assert.equal(progress.anyOf?.bestIndex, 1);
        assert.equal(progress.anyOf?.progressPct, 50);
        assert.equal(progress.totalCount, 2);
        assert.equal(progress.metCount, 1);
        assert.equal(progress.progressPct, 75);
    });

    it("is met when any one alternative is met", () => {
        const progress = computeTargetProgress(
            target(anyOfGroup({ any_of: [{ uploads: 3 }, {}] })),
            undefined,
            statsWith({ upload: 1, download: 1, uploads: 2 }),
            "binary",
            { adoptions: 12 },
        );
        assert.equal(progress.anyOf?.isMet, true);
        assert.equal(progress.metCount, 2);
        assert.equal(progress.isAllMet, true);
    });

    it("is not met while every alternative is unmet, even when the top-level requirements are", () => {
        const progress = computeTargetProgress(
            target(anyOfGroup({ any_of: [{ uploads: 3 }, { custom: { adoptions: 7 } }] })),
            undefined,
            statsWith({ upload: 1, download: 1, uploads: 2 }),
            "binary",
            { adoptions: 3 },
        );
        assert.equal(progress.isAllMet, false);
        assert.ok(progress.progressPct < 100);
    });

    it("still forecasts when an alternative needs no custom metric", () => {
        const progress = computeTargetProgress(
            target(anyOfGroup({ any_of: [{ uploads: 3 }, { custom: { adoptions: 7 } }] })),
            undefined,
            statsWith({ upload: 1, download: 1, uploads: 2 }),
            "binary",
            { adoptions: 3 },
        );
        assert.deepEqual(progress.noForecastItems, []);
    });

    it("gives no forecast when every alternative needs an unmet custom metric", () => {
        const g: GroupProgression = {
            ...anyOfGroup({ any_of: [{ custom: { adoptions: 7 } }, { custom: { proofs: 2 } }] }),
            requirements: { any_of: [{ custom: { adoptions: 10 } }, { custom: { proofs: 4 } }] },
        };
        const progress = computeTargetProgress(target(g), undefined, statsWith({}), "binary", { adoptions: 3, proofs: 2 });
        assert.deepEqual(progress.noForecastItems.map((i) => i.key), ["custom_proofs"]);
    });

    it("doesn't say it is only waiting on account age while the any_of is unmet", () => {
        const g: GroupProgression = {
            ...anyOfGroup({ account_age: 86400, any_of: [{ uploads: 3 }, { custom: { adoptions: 7 } }] }),
            requirements: { account_age: 10 * 86400, any_of: [{ uploads: 5 }, { custom: { adoptions: 10 } }] },
        };
        const joined = { join_date: new Date(Date.now() - 9 * 86400 * 1000) } as unknown as Tracker;
        const progress = computeTargetProgress(target(g), joined, statsWith({ uploads: 2 }), "binary", { adoptions: 3 });
        assert.notEqual(progress.forecastType, "waiting");
    });
});
