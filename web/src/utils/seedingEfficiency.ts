import type { Tracker, TrackerWithStats } from "../types/tracker";
import type { UnitSystemOption } from "../types/settings";
import { calculateReserveBuffer } from "./bonusConversion.ts";
import { bufferRatioOf, uploadAsBuffer } from "./buffer.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export type EfficiencyGrade = "A+" | "A" | "B" | "C" | "F";

// A fact about how a tracker compares with the others: a place in one of
// the rankings, or a rate far below the median.
export type EfficiencyBadge =
    | { kind: "top_upload"; rank: number }
    | { kind: "top_bonus"; rank: number }
    | { kind: "top_buffer"; rank: number }
    | { kind: "low_yield" };

// Grade bands, as a multiple of the baseline rate. Below the last band is F.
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
    // Bonus points earned, as the upload they'd buy; null without a conversion rate.
    bonusUpload: number | null;
    // Upload, plus bonus upload when they're combined, as buffer at the
    // tracker's buffer ratio. Download isn't taken off: this is what the
    // tracker earned, not what was spent.
    bufferGained: number | null;
    // bufferGained minus download.
    netBuffer: number | null;
    // Bytes earned per size unit seeded per day.
    uploadRate: number | null;
    bonusRate: number | null;
    // Buffer gained per size unit seeded per day. Shown and sorted on, but
    // the grade and rank use rate, which is in upload.
    bufferRate: number | null;
    // The rate the grade and rank use: upload, plus bonus when combined.
    rate: number | null;
    // rate divided by the baseline rate.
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
    // The rate grades are a multiple of: the target when one is set,
    // otherwise the median.
    baseline: number | null;
    baselineKind: "median" | "target";
    // Bytes in the size unit rates are per: 1 TB or 1 TiB.
    sizeUnit: number;
}

export interface EfficiencyOptions {
    combineBonusAndBuffer: boolean;
    unitSystem?: UnitSystemOption;
    // A rate to grade against instead of the median, as a fraction of seed
    // size earned per day, so it doesn't depend on TB vs TiB.
    target?: number | null;
}

export function median(values: number[]): number | null {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// The grade for a rate, relative to the baseline. canGrade is false when
// there's nothing to compare with; nothing earned is always F.
export function gradeFor(rate: number | null, baseline: number | null, canGrade: boolean): EfficiencyGrade | null {
    if (rate == null || !canGrade) return null;
    if (rate <= 0 || baseline == null || baseline <= 0) return "F";
    const relative = rate / baseline;
    return GRADE_BANDS.find((b) => relative >= b.atLeast)?.grade ?? "F";
}

// How many places each ranking hands out: 1, or 3 once there are enough
// trackers for a top three to mean something.
export function badgePlaces(comparable: number): number {
    return comparable >= 8 ? 3 : 1;
}

// Upload and bonus earned per size unit seeded per day, ranked against the
// user's other trackers and graded against their median or a target.
export function calculateSeedingEfficiency(
    trackersWithStats: TrackerWithStats[],
    { combineBonusAndBuffer, unitSystem, target = null }: EfficiencyOptions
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
        const bonusUpload = conversion && bpDelta != null ? calculateReserveBuffer(bpDelta, conversion) : null;

        const perUnitPerDay = (bytes: number | null) =>
            bytes == null || days <= 0 ? null : Math.max(0, bytes) / (averageSeedsize / sizeUnit) / days;
        const uploadRate = perUnitPerDay(uploadDelta);
        const bonusRate = perUnitPerDay(bonusUpload);
        const rate = uploadRate == null ? null : uploadRate + (combineBonusAndBuffer ? bonusRate ?? 0 : 0);

        const ratio = bufferRatioOf(tracker.definition);
        const bufferGained =
            uploadDelta == null ? null : uploadAsBuffer(uploadDelta + (combineBonusAndBuffer ? bonusUpload ?? 0 : 0), ratio);
        const netBuffer = bufferGained == null || downloadDelta == null ? null : bufferGained - downloadDelta;
        const bufferRate = perUnitPerDay(bufferGained);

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
            bonusUpload,
            bufferGained,
            netBuffer,
            uploadRate,
            bonusRate,
            bufferRate,
            rate,
            relative: null,
            rank: null,
            grade: null,
            badges: [],
        });
    }

    const rated = metrics.filter((m) => m.rate != null);
    const medianRate = median(rated.map((m) => m.rate!).filter((r) => r > 0));
    const comparable = rated.length;
    // A target needs no other tracker to compare with; the median needs two.
    const baseline = target != null ? target * sizeUnit : medianRate;
    const canGrade = target != null ? comparable >= 1 : comparable >= 2;

    for (const m of metrics) {
        m.grade = gradeFor(m.rate, baseline, canGrade);
        m.relative = m.rate != null && baseline ? m.rate / baseline : null;
        if (m.grade === "F" && canGrade) m.badges.push({ kind: "low_yield" });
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
        award("top_buffer", (m) => m.bufferRate);
        award("top_bonus", (m) => m.bonusRate);
        award("top_upload", (m) => m.uploadRate);
    }

    untracked.sort((a, b) => a.name.localeCompare(b.name));
    return { metrics, untracked, median: medianRate, baseline, baselineKind: target != null ? "target" : "median", sizeUnit };
}
