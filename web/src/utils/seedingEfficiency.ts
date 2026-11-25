import type { Tracker, TrackerWithStats } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { calculateReserveBuffer } from "./bonusConversion.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export type EfficiencyGrade = "A+" | "A" | "B" | "C" | "F";

// A fact about how a tracker compares with the others: a place in one of
// the rankings, or a rate far below the median.
export type EfficiencyBadge =
    | { kind: "top_upload"; rank: number }
    | { kind: "top_bonus"; rank: number }
    | { kind: "top_buffer"; rank: number }
    | { kind: "low_yield" };

// Grade bands, as a multiple of the median rate. Below the last band is F.
export const GRADE_BANDS: readonly { grade: EfficiencyGrade; atLeast: number }[] = [
    { grade: "A+", atLeast: 3 },
    { grade: "A", atLeast: 1.5 },
    { grade: "B", atLeast: 0.75 },
    { grade: "C", atLeast: 0.25 },
];

export interface EfficiencyMetric {
    tracker: Tracker;
    // Seed size now.
    seedsize: number;
    // The mean of the seed sizes at the start and end of the range, which
    // rates are per; just the current one when the start has none.
    averageSeedsize: number;
    // False when the start of the range has no seed size to average with.
    seedsizeAveraged: boolean;
    seedingCount: number | null;
    // How many days of data the change covers. Trackers added part way
    // through a range cover less than the range.
    days: number;
    uploadDelta: number | null;
    downloadDelta: number | null;
    bpDelta: number | null;
    // Bonus points earned, as upload buffer; null without a conversion rate.
    bonusBuffer: number | null;
    // Upload, plus bonus buffer when they're combined. Download isn't
    // taken off: this is what the tracker earned, not what was spent.
    bufferGained: number | null;
    // bufferGained minus download.
    netBuffer: number | null;
    // Bytes earned per size unit seeded per day.
    uploadRate: number | null;
    bonusRate: number | null;
    // The rate the grade and rank use: upload, plus bonus when combined.
    rate: number | null;
    // The same earnings over the whole range, as a percentage of the
    // average seed size. Not per day, so a tracker with fewer days of
    // data than the others shows less.
    uploadShare: number | null;
    bonusShare: number | null;
    share: number | null;
    // rate divided by the median rate.
    relative: number | null;
    // Position by rate, 1 being the highest.
    rank: number | null;
    grade: EfficiencyGrade | null;
    badges: EfficiencyBadge[];
}

export interface EfficiencyResult {
    // Trackers that report a seed size, best rate first.
    metrics: EfficiencyMetric[];
    // Active trackers without a seed size, which can't have a rate.
    untracked: Tracker[];
    // Median rate of the trackers that earned anything; null when none did.
    median: number | null;
    // Median share, likewise.
    medianShare: number | null;
    // Bytes in the size unit rates are per: 1 TB or 1 TiB.
    sizeUnit: number;
}

export interface EfficiencyOptions {
    combineBonusAndBuffer: boolean;
    unitSystem?: UnitSystemOption;
}

export function median(values: number[]): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// The grade for a rate, relative to the median. Needs at least two trackers
// to compare; nothing earned is always F.
export function gradeFor(rate: number | null, medianRate: number | null, comparable: number): EfficiencyGrade | null {
    if (rate == null || comparable < 2) return null;
    if (rate <= 0 || medianRate == null || medianRate <= 0) return "F";
    const relative = rate / medianRate;
    return GRADE_BANDS.find((b) => relative >= b.atLeast)?.grade ?? "F";
}

// How many places each ranking hands out: 1, or 3 once there are enough
// trackers for a top three to mean something.
export function badgePlaces(comparable: number): number {
    return comparable >= 8 ? 3 : 1;
}

// Upload and bonus earned per size unit seeded per day, graded and ranked
// against the user's other trackers.
export function calculateSeedingEfficiency(
    trackersWithStats: TrackerWithStats[],
    { combineBonusAndBuffer, unitSystem }: EfficiencyOptions
): EfficiencyResult {
    const sizeUnit = unitSystem === "decimal" ? 1e12 : 2 ** 40;
    const untracked: Tracker[] = [];
    const metrics: EfficiencyMetric[] = [];

    for (const { tracker, stats } of trackersWithStats) {
        if (!tracker.is_active) continue;
        const seedsize = stats?.current.seedsize ?? null;
        if (!stats || seedsize == null || seedsize <= 0) {
            untracked.push(tracker);
            continue;
        }

        const startSeedsize = stats.previous.seedsize ?? null;
        const seedsizeAveraged = startSeedsize != null && startSeedsize > 0;
        const averageSeedsize = seedsizeAveraged ? (startSeedsize + seedsize) / 2 : seedsize;

        const days = Math.max(0, (new Date(stats.end).getTime() - new Date(stats.start).getTime()) / DAY_MS);
        const uploadDelta = stats.delta.upload ?? null;
        const downloadDelta = stats.delta.download ?? null;
        const bpDelta = stats.delta.bonus_points ?? null;
        const conversion = tracker.definition?.bonus_conversion?.upload;
        const bonusBuffer = conversion && bpDelta != null ? calculateReserveBuffer(bpDelta, conversion) : null;

        const perUnitPerDay = (bytes: number | null) =>
            bytes == null || days <= 0 ? null : Math.max(0, bytes) / (averageSeedsize / sizeUnit) / days;
        const uploadRate = perUnitPerDay(uploadDelta);
        const bonusRate = perUnitPerDay(bonusBuffer);
        const rate = uploadRate == null ? null : uploadRate + (combineBonusAndBuffer ? bonusRate ?? 0 : 0);

        const percentOfSeed = (bytes: number | null) =>
            bytes == null || days <= 0 ? null : (Math.max(0, bytes) / averageSeedsize) * 100;
        const uploadShare = percentOfSeed(uploadDelta);
        const bonusShare = percentOfSeed(bonusBuffer);
        const share = uploadShare == null ? null : uploadShare + (combineBonusAndBuffer ? bonusShare ?? 0 : 0);

        const bufferGained = uploadDelta == null ? null : uploadDelta + (combineBonusAndBuffer ? bonusBuffer ?? 0 : 0);
        const netBuffer = bufferGained == null || downloadDelta == null ? null : bufferGained - downloadDelta;

        metrics.push({
            tracker,
            seedsize,
            averageSeedsize,
            seedsizeAveraged,
            seedingCount: stats.current.seeding ?? null,
            days,
            uploadDelta,
            downloadDelta,
            bpDelta,
            bonusBuffer,
            bufferGained,
            netBuffer,
            uploadRate,
            bonusRate,
            rate,
            uploadShare,
            bonusShare,
            share,
            relative: null,
            rank: null,
            grade: null,
            badges: [],
        });
    }

    const rated = metrics.filter((m) => m.rate != null);
    const medianRate = median(rated.map((m) => m.rate!).filter((r) => r > 0));
    const medianShare = median(rated.map((m) => m.share ?? 0).filter((s) => s > 0));
    const comparable = rated.length;

    for (const m of metrics) {
        m.grade = gradeFor(m.rate, medianRate, comparable);
        m.relative = m.rate != null && medianRate ? m.rate / medianRate : null;
        if (m.grade === "F" && comparable >= 2) m.badges.push({ kind: "low_yield" });
    }

    // Best rate first, then name, so ranks are stable between renders.
    const byName = (a: EfficiencyMetric, b: EfficiencyMetric) => a.tracker.name.localeCompare(b.tracker.name);
    const by = (value: (m: EfficiencyMetric) => number | null) => (a: EfficiencyMetric, b: EfficiencyMetric) =>
        (value(b) ?? -Infinity) - (value(a) ?? -Infinity) || byName(a, b);

    metrics.sort(by((m) => m.rate));
    rated.sort(by((m) => m.rate)).forEach((m, i) => (m.rank = i + 1));

    if (comparable >= 2) {
        const places = badgePlaces(comparable);
        const award = (kind: "top_upload" | "top_bonus" | "top_buffer", value: (m: EfficiencyMetric) => number | null) => {
            rated
                .filter((m) => (value(m) ?? 0) > 0)
                .sort(by(value))
                .slice(0, places)
                .forEach((m, i) => m.badges.unshift({ kind, rank: i + 1 }));
        };
        award("top_buffer", (m) => m.bufferGained);
        award("top_bonus", (m) => m.bonusRate);
        award("top_upload", (m) => m.uploadRate);
    }

    untracked.sort((a, b) => a.name.localeCompare(b.name));
    return { metrics, untracked, median: medianRate, medianShare, sizeUnit };
}
