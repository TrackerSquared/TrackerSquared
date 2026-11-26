import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { presetRangeDays, rangeLabel as formatRangeLabel } from "../../utils/ranges";
import {
    badgePlaces,
    calculateSeedingEfficiency,
    GRADE_BANDS,
    type EfficiencyBadge,
    type EfficiencyGrade,
    type EfficiencyMetric,
} from "../../utils/seedingEfficiency";
import { nextSort } from "../../utils/tableSort";
import { useUrlState } from "../../hooks/useUrlState";
import { useStoredState } from "../../hooks/useStoredState";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { FilterPopover } from "../common/FilterPopover";
import { InlineChoice } from "../common/InlineChoice";
import { RangePills } from "../common/RangePills";
import { SortableHeader } from "../common/SortableHeader";
import { CHIP_CLASS } from "../ui/chipStyles";
import { BufferIcon, CoinIcon, SearchIcon, SlidersIcon, UploadArrowIcon } from "../ui/icons";
import { SectionCard } from "../ui/SectionCard";
import { StatCard } from "../ui/StatCard";
import { inputClass } from "../ui/formStyles";

interface SeedingEfficiencyTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
}

// What earnings are shown as: per size unit seeded, or as a percentage of
// seed size; and the period they're per. Both only scale every tracker by
// the same amount, so grades and ranks don't change with them.
type Unit = "size" | "percent";
type Period = "day" | "week" | "month";
type SortColumn = "rank" | "name" | "seedsize" | "upload" | "bonus" | "buffer";

const SORT_PARAM = oneOfParam<SortColumn>(["rank", "name", "seedsize", "upload", "bonus", "buffer"]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const UNIT_PARAM = oneOfParam<Unit>(["size", "percent"]);
const UNIT_KEY = storageKey("analytics", "efficiency_unit");
const PERIOD_PARAM = oneOfParam<Period>(["day", "week", "month"]);
// A month is 30 days, as in the range presets.
const PERIOD_DAYS: Record<Period, number> = { day: 1, week: 7, month: 30 };

// The period matching a range's length, so by default the figures are what
// actually happened. Week for ranges without a fixed length.
function defaultPeriod(range: QueryRange): Period {
    const days = presetRangeDays(range);
    return (Object.keys(PERIOD_DAYS) as Period[]).find((p) => PERIOD_DAYS[p] === days) ?? "week";
}

// What grades are a multiple of. perDay is a target as a fraction of seed
// size earned per day, kept when switching back to the median so it isn't
// lost; null until one is entered.
interface GradeBasis {
    basis: "median" | "target";
    perDay: number | null;
}
const GRADE_KEY = storageKey("analytics", "efficiency_grade");
const DEFAULT_GRADE: GradeBasis = { basis: "median", perDay: null };
function parseGradeBasis(value: unknown): GradeBasis | undefined {
    if (!value || typeof value !== "object") return undefined;
    const { basis, perDay } = value as Record<string, unknown>;
    if (basis !== "median" && basis !== "target") return undefined;
    if (perDay !== null && !(typeof perDay === "number" && Number.isFinite(perDay) && perDay > 0)) return undefined;
    return { basis, perDay };
}

const SORT_KEY = storageKey("analytics", "efficiency_sort");
const DIR_KEY = storageKey("analytics", "efficiency_dir");

const GRADE_CLASSES: Record<EfficiencyGrade, string> = {
    "A+": "bg-success/10 text-success-fg border-success/30",
    A: "tone-viz-8 bg-tone/10 text-tone-fg border-tone/30",
    B: "bg-accent/10 text-accent-fg border-accent/30",
    C: "bg-warning/10 text-warning-fg border-warning/30",
    F: "bg-danger/10 text-danger-fg border-danger/30",
};

const BADGE_COLORS: Record<EfficiencyBadge["kind"], string> = {
    top_upload: "bg-success-soft text-success-strong ring-success-line",
    top_bonus: "bg-warning-soft text-warning-strong ring-warning-line",
    top_buffer: "tone-buffer bg-tone-soft text-tone-fg ring-tone-line",
    low_yield: "bg-danger-soft text-danger-strong ring-danger-line",
};

// One icon per ranking, used on the cards, the badges and the key so they
// read as one set.
const RANK_ICONS = {
    top_upload: <UploadArrowIcon strokeWidth={2.5} />,
    top_bonus: <CoinIcon />,
    top_buffer: <BufferIcon strokeWidth={2.2} />,
} as const;
const RANK_ICON_COLORS = {
    top_upload: "text-success-fg",
    top_bonus: "text-warning-fg",
    top_buffer: "tone-buffer text-tone-fg",
} as const;

const isLow = (m: EfficiencyMetric) => m.badges.some((b) => b.kind === "low_yield");

function formatMultiple(relative: number): string {
    return `${relative >= 10 ? relative.toFixed(0) : relative.toFixed(1)}×`;
}

function formatPercent(percent: number): string {
    const digits = percent >= 100 || percent === 0 ? 0 : percent >= 10 ? 1 : 2;
    return `${percent.toFixed(digits)}%`;
}

function formatCount(n: number): string {
    return n >= 10 ? Math.round(n).toLocaleString() : n.toFixed(1);
}

export function SeedingEfficiencyTab({ trackersWithStats, range = "1w" }: SeedingEfficiencyTabProps) {
    const { settings } = useSettings();
    const units = settings.unitSystem;
    const combined = settings.combineBonusAndBuffer;
    const unit = units === "decimal" ? "TB" : "TiB";
    const isCurrent = range === "all";
    const rangeText = isCurrent ? "since tracking began" : `over ${range ? formatRangeLabel(range) : "the custom range"}`;

    // Kept in the URL. The sort and unit are also remembered between visits;
    // the period isn't, so its default can follow the range.
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [sortColumn, setSortColumn] = useUrlState("sort", SORT_PARAM, "rank", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "asc", { remember: DIR_KEY });
    const [unitView, setUnitView] = useUrlState("unit", UNIT_PARAM, "size", { remember: UNIT_KEY });
    const [period, setPeriod] = useUrlState("per", PERIOD_PARAM, defaultPeriod(range));
    const isPercent = unitView === "percent";
    const periodDays = PERIOD_DAYS[period];
    const [grade, setGrade] = useStoredState(GRADE_KEY, DEFAULT_GRADE, parseGradeBasis);
    const target = grade.basis === "target" ? grade.perDay : null;

    const result = useMemo(
        () => calculateSeedingEfficiency(trackersWithStats, { combineBonusAndBuffer: combined, unitSystem: units, target }),
        [trackersWithStats, combined, units, target]
    );
    const { metrics, untracked, median, baseline, baselineKind, sizeUnit } = result;
    const baseWord = baselineKind === "target" ? "target" : "median";
    const hasBonus = metrics.some((m) => m.bonusUpload != null);

    const signed = (bytes: number) =>
        `${bytes > 0 ? "+" : bytes < 0 ? "-" : ""}${bytesToString(Math.abs(bytes), units)}`;
    // A rate per size unit per day, scaled to the chosen period and unit.
    const amount = (ratePerDay: number) =>
        isPercent
            ? formatPercent(((ratePerDay * periodDays) / sizeUnit) * 100)
            : bytesToString(ratePerDay * periodDays, units);
    const suffix = isPercent ? ` of seed size / ${period}` : ` / ${unit} / ${period}`;
    const earned = (ratePerDay: number | null) => (ratePerDay == null ? "—" : `${amount(ratePerDay)}${suffix}`);
    const perText = isPercent ? `as a share of seed size per ${period}` : `per ${unit} seeded per ${period}`;
    const cardLabel = (what: string) => (isPercent ? `Top ${what}, % of seed / ${period}` : `Top ${what} / ${unit} / ${period}`);

    // The target input works in what's on screen: GiB (or GB) per size unit,
    // or percent, per the chosen period.
    const smallUnit = sizeUnit / (units === "decimal" ? 1000 : 1024);
    const targetToInput = (perDay: number) => (isPercent ? perDay * periodDays * 100 : (perDay * periodDays * sizeUnit) / smallUnit);
    const inputToTarget = (value: number) => (isPercent ? value / 100 / periodDays : (value * smallUnit) / sizeUnit / periodDays);
    const inputSuffix = isPercent ? `% of seed size / ${period}` : `${units === "decimal" ? "GB" : "GiB"} / ${unit} / ${period}`;

    // The unit and period as words in a sentence, e.g. "25 GiB / TiB / week".
    const unitChoice = (
        <InlineChoice
            aria-label="Show earnings"
            value={unitView}
            onChange={setUnitView}
            options={[
                { value: "size", label: unit, menuLabel: `per ${unit} seeded` },
                { value: "percent", label: "of seed size", menuLabel: "% of seed size" },
            ]}
        />
    );
    const periodChoice = (
        <InlineChoice
            aria-label="Per"
            value={period}
            onChange={setPeriod}
            width={120}
            options={(Object.keys(PERIOD_DAYS) as Period[]).map((p) => ({ value: p, label: p }))}
        />
    );
    const sentence = (ratePerDay: number | null) =>
        ratePerDay == null ? (
            <span className="font-semibold text-fg-secondary">—</span>
        ) : (
            <>
                <span className="font-semibold text-fg-secondary">
                    {isPercent ? amount(ratePerDay) : `${amount(ratePerDay)} /`}
                </span>{" "}
                {unitChoice} <span className="font-semibold text-fg-secondary">/</span> {periodChoice}
            </>
        );

    const settingsActive = unitView !== "size" || period !== defaultPeriod(range) || grade.basis !== "median";
    const resetSettings = () => {
        setUnitView("size");
        setPeriod(defaultPeriod(range));
        setGrade((prev) => ({ ...prev, basis: "median" }));
    };

    const rankingNames = {
        top_upload: `Top upload ${perText}`,
        top_bonus: `Top bonus ${perText}`,
        top_buffer: `Top buffer gained ${perText}`,
    } as const;

    const place = (rank: number) => (rank === 1 ? "Highest" : `${rank === 2 ? "2nd" : "3rd"} highest`);

    const badgeTitle = (b: EfficiencyBadge, m: EfficiencyMetric): string => {
        switch (b.kind) {
            case "top_upload":
                return `${place(b.rank)} for upload: ${earned(m.uploadRate)}, ${rangeText}`;
            case "top_bonus":
                return `${place(b.rank)} for bonus: ${earned(m.bonusRate)}, ${rangeText}`;
            case "top_buffer":
                return `${place(b.rank)} for buffer gained: ${earned(m.bufferRate)}, ${rangeText}`;
            case "low_yield":
                return `Under a quarter of the ${baseWord} ${combined ? "upload and bonus" : "upload"} ${perText}`;
        }
    };

    const gradeTitle = (m: EfficiencyMetric): string => {
        if (m.rate == null) return "Not enough data in this range";
        if (m.grade == null) return "Needs at least two trackers to compare";
        if (m.relative == null) return "Nothing earned";
        return `${earned(m.rate)}, ${formatMultiple(m.relative)} the ${baseWord} of ${earned(baseline)}`;
    };

    // The headline facts: who leads each ranking, and how much seed size
    // sits on trackers earning far less than the rest.
    const leader = (kind: Exclude<EfficiencyBadge["kind"], "low_yield">) =>
        metrics.find((m) => m.badges.some((b) => b.kind === kind && "rank" in b && b.rank === 1));
    const topUpload = leader("top_upload");
    const topBonus = leader("top_bonus");
    const topBuffer = leader("top_buffer");
    const lowYield = metrics.filter(isLow);
    const lowYieldSize = lowYield.reduce((sum, m) => sum + m.seedsize, 0);
    const places = badgePlaces(metrics.filter((m) => m.rate != null).length);
    const badgePlacesNote = places > 1 ? `Top ${places} in each, numbered by place` : "Highest tracker in each";

    const rows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const list = metrics.filter(
            (m) => !q || m.tracker.name.toLowerCase().includes(q) || trackerLabel(m.tracker).toLowerCase().includes(q)
        );
        // Missing values sort last whichever way round.
        const value = (m: EfficiencyMetric): number | null => {
            switch (sortColumn) {
                case "rank":
                    return m.rank;
                case "seedsize":
                    return m.seedsize;
                case "upload":
                    return m.uploadRate;
                case "bonus":
                    return m.bonusRate;
                case "buffer":
                    return m.bufferRate;
                case "name":
                    return null;
            }
        };
        const dir = sortDirection === "asc" ? 1 : -1;
        return [...list].sort((a, b) => {
            if (sortColumn === "name") return dir * a.tracker.name.localeCompare(b.tracker.name);
            const va = value(a);
            const vb = value(b);
            if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
            return dir * (va - vb) || a.tracker.name.localeCompare(b.tracker.name);
        });
    }, [metrics, searchQuery, sortColumn, sortDirection]);
    const columnCount = 5 + (hasBonus ? 1 : 0) + (combined ? 1 : 0);

    const seedsizeTitle = (m: EfficiencyMetric) =>
        m.seedsizeAveraged
            ? `Averaged with the start of the range: ${bytesToString(m.averageSeedsize, units)}. Rates are per this.`
            : "No seed size at the start of the range, so rates are per the current one.";
    // What Buffer Gained would come to per period at the range's pace, how
    // long the upload earned takes to match the seed size, and what was
    // downloaded against it.
    const bufferTitle = (m: EfficiencyMetric) => {
        const lines: string[] = [];
        if (m.bufferGained != null && m.days > 0) {
            const perPeriod = (m.bufferGained / m.days) * periodDays;
            let line = `At this rate: ${signed(perPeriod)} / ${period}`;
            // Seed size is matched by upload, not by buffer.
            const uploadPerPeriod = (((m.uploadDelta ?? 0) + (m.bonusUpload ?? 0)) / m.days) * periodDays;
            if (uploadPerPeriod > 0) {
                const n = m.seedsize / uploadPerPeriod;
                line += ` · earns its seed size in ${formatCount(n)} ${period}${n === 1 ? "" : "s"}, if the seed size stays the same`;
            }
            lines.push(line);
        }
        lines.push(
            m.downloadDelta == null || m.netBuffer == null
                ? `No download data ${rangeText}`
                : `Downloaded ${bytesToString(m.downloadDelta, units)} · Net ${signed(m.netBuffer)}, ${rangeText}`
        );
        return lines.join("\n");
    };

    const handleSort = (col: SortColumn) => {
        const next = nextSort({ field: sortColumn, direction: sortDirection }, col, ["name", "rank"]);
        setSortColumn(next.field);
        setSortDirection(next.direction);
    };

    const header = (col: SortColumn, label: string, title?: string, align: "left" | "right" = "right") => (
        <SortableHeader
            field={col}
            label={label}
            title={title}
            sortField={sortColumn}
            sortDirection={sortDirection}
            onSort={handleSort}
            align={align}
        />
    );

    return (
        <div className="space-y-6">
            <div className={`grid grid-cols-2 gap-4 ${hasBonus ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
                <StatCard
                    label={cardLabel("upload")}
                    icon={<span className={RANK_ICON_COLORS.top_upload}>{RANK_ICONS.top_upload}</span>}
                    value={topUpload ? amount(topUpload.uploadRate ?? 0) : "—"}
                    detail={topUpload?.tracker.name ?? "Nothing uploaded in this range"}
                />
                {hasBonus && (
                    <StatCard
                        label={cardLabel("bonus")}
                        icon={<span className={RANK_ICON_COLORS.top_bonus}>{RANK_ICONS.top_bonus}</span>}
                        value={topBonus ? amount(topBonus.bonusRate ?? 0) : "—"}
                        detail={topBonus?.tracker.name ?? "No bonus earned in this range"}
                    />
                )}
                <StatCard
                    label={cardLabel("buffer gained")}
                    icon={<span className={RANK_ICON_COLORS.top_buffer}>{RANK_ICONS.top_buffer}</span>}
                    value={topBuffer ? amount(topBuffer.bufferRate ?? 0) : "—"}
                    detail={topBuffer?.tracker.name ?? "No buffer gained in this range"}
                />
                <StatCard
                    label="Seed size on low yield"
                    value={bytesToString(lowYieldSize, units)}
                    tone={lowYield.length > 0 ? "warn" : "default"}
                    detail={
                        lowYield.length > 0
                            ? `${lowYield.length} ${lowYield.length === 1 ? "tracker" : "trackers"} under ¼ of the ${baseWord}`
                            : "No tracker far below the rest"
                    }
                />
            </div>

            <SectionCard
                className="overflow-hidden"
                title="Seeding efficiency"
                subtitle={`Upload${combined ? " and bonus" : ""} earned ${perText}, at the pace ${rangeText}. ${
                    baselineKind === "target"
                        ? `Grades compare each tracker with your target of ${earned(baseline)}.`
                        : "Grades compare each tracker with the median of your trackers."
                }`}
                actions={
                    <>
                        <FilterPopover
                            icon={<SlidersIcon />}
                            heading="Options"
                            summary={`${isPercent ? "% of seed" : `per ${unit}`} / ${period}${grade.basis === "target" ? " · target" : ""}`}
                            active={settingsActive}
                            onReset={resetSettings}
                            width={320}
                        >
                            <div className="px-3 pb-2 space-y-3 text-xs">
                                <SettingRow label="Show earnings">
                                    <RangePills
                                        presets={[
                                            { value: "size", label: `per ${unit} seeded`, title: `What each ${unit} seeded earns` },
                                            { value: "percent", label: "% of seed size", title: "Earnings as a share of seed size" },
                                        ]}
                                        value={unitView}
                                        onChange={setUnitView}
                                    />
                                </SettingRow>
                                <SettingRow label="Per">
                                    <RangePills
                                        presets={(Object.keys(PERIOD_DAYS) as Period[]).map((p) => ({
                                            value: p,
                                            label: p,
                                            title: `At the pace ${rangeText}, scaled to a ${p}`,
                                        }))}
                                        value={period}
                                        onChange={setPeriod}
                                    />
                                </SettingRow>
                                <SettingRow label="Grade against">
                                    <RangePills
                                        presets={[
                                            { value: "median", label: "median", title: "The median of your trackers" },
                                            { value: "target", label: "target", title: "A rate you choose" },
                                        ]}
                                        value={grade.basis}
                                        onChange={(basis) => setGrade((prev) => ({ ...prev, basis }))}
                                    />
                                    {grade.basis === "target" && (
                                        <TargetInput
                                            key={`${unitView}-${period}-${units}`}
                                            initial={grade.perDay == null ? "" : formatInput(targetToInput(grade.perDay))}
                                            suffix={inputSuffix}
                                            onSave={(value) => setGrade({ basis: "target", perDay: value == null ? null : inputToTarget(value) })}
                                        />
                                    )}
                                </SettingRow>
                                <p className="pt-2 border-t border-line-subtle text-2xs text-fg-muted">
                                    Scaled from the pace over the selected range. Ranks don't change.
                                </p>
                            </div>
                        </FilterPopover>
                        <div className="relative w-full sm:w-56">
                            <input
                                type="text"
                                placeholder="Filter trackers…"
                                aria-label="Filter trackers"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={`${inputClass("sm")} w-full pl-8`}
                            />
                            <SearchIcon className="w-4 h-4 text-fg-subtle absolute left-2.5 top-2" />
                        </div>
                    </>
                }
            >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-2xs text-fg-muted">
                    {(Object.keys(rankingNames) as (keyof typeof rankingNames)[])
                        .filter((kind) => hasBonus || kind !== "top_bonus")
                        .map((kind) => (
                            <span key={kind} className="flex items-center gap-1.5">
                                <span className={`${CHIP_CLASS} ${BADGE_COLORS[kind]} inline-flex items-center [&_svg]:w-3 [&_svg]:h-3`}>
                                    {RANK_ICONS[kind]}
                                </span>
                                {rankingNames[kind]}
                            </span>
                        ))}
                    <span className="text-fg-subtle">
                        {badgePlacesNote}
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-2xs text-fg-muted">
                    <span className="inline-flex flex-wrap items-center gap-x-1">
                        {baselineKind === "target" ? (
                            <>
                                Target: {sentence(baseline)}
                                <span className="text-fg-subtle">· median {earned(median)}</span>
                            </>
                        ) : (
                            <>Median: {sentence(median)}</>
                        )}
                    </span>
                    <span>
                        {GRADE_BANDS.map((b) => `${b.grade} ≥ ${b.atLeast}×`).join(" · ")} · F &lt; {GRADE_BANDS[GRADE_BANDS.length - 1].atLeast}×
                    </span>
                </div>

                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-line-subtle text-3xs font-semibold text-fg-subtle uppercase tracking-wider select-none">
                                <SortableHeader
                                    field="rank"
                                    label="#"
                                    title={`Ranked by ${combined ? "upload plus bonus" : "upload"} ${perText}, the rate the grade uses`}
                                    sortField={sortColumn}
                                    sortDirection={sortDirection}
                                    onSort={handleSort}
                                    className="pl-6 sm:pl-7 w-12"
                                />
                                {header("name", "Tracker", undefined, "left")}
                                {header("seedsize", "Seed Size")}
                                {header("upload", "Upload", `Uploaded ${rangeText}, and ${perText}`)}
                                {hasBonus && header("bonus", "Bonus Upload", `Bonus points earned ${rangeText} as the upload they'd buy, and ${perText}`)}
                                {combined &&
                                    header(
                                        "buffer",
                                        "Buffer Gained",
                                        `Upload plus bonus upload ${rangeText}, as buffer at each tracker's buffer ratio, and ${perText}. Download isn't taken off; hover a value for the net. Rank and grade use upload and bonus, not buffer.`
                                    )}
                                <th scope="col" className="py-3 px-3 pr-6 sm:pr-7 text-center w-20 whitespace-nowrap">
                                    Grade
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle">
                            {rows.length > 0 ? (
                                rows.map((m) => {
                                    const high = m.relative != null && m.relative >= 1.5;
                                    const low = isLow(m);
                                    return (
                                        <tr key={m.tracker.slug} className="hover:bg-muted transition">
                                            <td className="py-3.5 pl-6 sm:pl-7 pr-3 font-mono font-bold text-fg-subtle">
                                                {m.rank != null ? `#${m.rank}` : "—"}
                                            </td>

                                            <td className="py-3.5 px-3">
                                                <Link to={trackerPath(m.tracker)} className="group flex items-center gap-2.5 min-w-0">
                                                    <TrackerAvatar
                                                        slug={m.tracker.slug}
                                                        label={m.tracker.definition?.abbr}
                                                        name={m.tracker.name}
                                                        size="sm"
                                                        className="rounded-lg shadow-2xs"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-fg text-sm group-hover:text-accent-fg transition-colors truncate">
                                                            {m.tracker.name}
                                                        </div>
                                                        {m.badges.length > 0 && (
                                                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                                                {m.badges.map((b) => (
                                                                    <span
                                                                        key={b.kind}
                                                                        title={badgeTitle(b, m)}
                                                                        aria-label={badgeTitle(b, m)}
                                                                        className={`${CHIP_CLASS} ${BADGE_COLORS[b.kind]} inline-flex items-center gap-0.5 [&_svg]:w-3 [&_svg]:h-3`}
                                                                    >
                                                                        {b.kind === "low_yield" ? (
                                                                            "Low yield"
                                                                        ) : (
                                                                            <>
                                                                                {RANK_ICONS[b.kind]}
                                                                                {b.rank > 1 && <span className="tabular-nums">#{b.rank}</span>}
                                                                            </>
                                                                        )}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </Link>
                                            </td>

                                            <td className="py-3.5 px-3 text-right whitespace-nowrap" title={seedsizeTitle(m)}>
                                                <div className="font-bold text-fg">{bytesToString(m.seedsize, units)}</div>
                                                <div className="text-2xs text-fg-subtle">
                                                    {m.seedingCount != null ? `${m.seedingCount.toLocaleString()} torrents` : "—"}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-mono font-bold text-fg">
                                                    {m.uploadDelta != null && m.uploadDelta > 0 ? `+${bytesToString(m.uploadDelta, units)}` : "0 B"}
                                                </div>
                                                <div
                                                    className={`text-2xs ${
                                                        !combined && high
                                                            ? "text-success-fg font-semibold"
                                                            : !combined && low
                                                            ? "text-danger-fg font-semibold"
                                                            : "text-fg-subtle"
                                                    }`}
                                                >
                                                    {earned(m.uploadRate)}
                                                </div>
                                            </td>

                                            {hasBonus && (
                                                <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                    <div className="font-mono font-bold text-warning-fg">
                                                        {m.bonusUpload != null && m.bonusUpload > 0
                                                            ? `+${bytesToString(m.bonusUpload, units)}`
                                                            : m.bpDelta != null && m.bpDelta > 0
                                                            ? `+${Math.round(m.bpDelta).toLocaleString()} BP`
                                                            : "—"}
                                                    </div>
                                                    <div className="text-2xs text-fg-subtle">
                                                        {m.bonusUpload != null ? earned(m.bonusRate) : "No conversion rate"}
                                                    </div>
                                                </td>
                                            )}

                                            {combined && (
                                                <td className="py-3.5 px-3 text-right whitespace-nowrap" title={bufferTitle(m)}>
                                                    <div
                                                        className={`font-mono font-black ${
                                                            m.bufferGained == null || m.bufferGained === 0
                                                                ? "text-fg"
                                                                : m.bufferGained > 0
                                                                ? "text-success-fg"
                                                                : "text-danger-fg"
                                                        }`}
                                                    >
                                                        {m.bufferGained == null ? "—" : signed(m.bufferGained)}
                                                    </div>
                                                    <div
                                                        className="text-2xs text-fg-subtle"
                                                        title={`Buffer gained ${perText}`}
                                                    >
                                                        {earned(m.bufferRate)}
                                                    </div>
                                                </td>
                                            )}

                                            <td className="py-3.5 px-3 pr-6 sm:pr-7 text-center whitespace-nowrap" title={gradeTitle(m)}>
                                                {m.grade ? (
                                                    <>
                                                        <span className={`inline-block font-black text-xs px-2.5 py-1 rounded-lg border ${GRADE_CLASSES[m.grade]}`}>
                                                            {m.grade}
                                                        </span>
                                                        {m.relative != null && (
                                                            <div className="text-3xs text-fg-subtle mt-0.5 tabular-nums">
                                                                {formatMultiple(m.relative)} median
                                                            </div>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span className="text-fg-subtle">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan={columnCount} className="py-8 text-center text-fg-subtle">
                                        {metrics.length === 0 ? "No active tracker reports a seed size." : "No trackers match your search."}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>

                    {untracked.length > 0 && (
                        <p className="px-6 sm:px-7 py-4 border-t border-line-subtle text-2xs text-fg-muted">
                            <span className="font-semibold text-fg-secondary">Not included:</span>{" "}
                            {untracked.map((t) => t.name).join(", ")} {untracked.length === 1 ? "doesn't" : "don't"} report a seed size.
                        </p>
                    )}
                </div>
            </SectionCard>
        </div>
    );
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="space-y-1.5">
            <div className="text-3xs font-semibold text-fg-subtle uppercase tracking-wider">{label}</div>
            {children}
        </div>
    );
}

// Enough digits to read back what was typed, without float noise.
function formatInput(value: number): string {
    return String(Number(value.toPrecision(4)));
}

// The target rate, typed in the units on screen. Saved as you type; cleared
// means no target, so grades fall back to the median. Anything that isn't a
// number above 0 is refused rather than corrected, keeping the last good
// target. Remounted (by key) when the units change, to show the
// stored target in the new ones.
function TargetInput({ initial, suffix, onSave }: { initial: string; suffix: string; onSave: (value: number | null) => void }) {
    const [draft, setDraft] = useState(initial);
    const trimmed = draft.trim();
    const value = Number(trimmed);
    const invalid = trimmed !== "" && !(Number.isFinite(value) && value > 0);

    return (
        <div className="space-y-1">
            <label className="flex items-center gap-2">
                <input
                    type="text"
                    inputMode="decimal"
                    aria-label="Target"
                    aria-invalid={invalid}
                    value={draft}
                    onChange={(e) => {
                        setDraft(e.target.value);
                        const text = e.target.value.trim();
                        const next = Number(text);
                        if (text === "") onSave(null);
                        else if (Number.isFinite(next) && next > 0) onSave(next);
                    }}
                    className={`${inputClass("sm")} w-24`}
                />
                <span className="text-fg-muted whitespace-nowrap">{suffix}</span>
            </label>
            {invalid ? (
                <p className="text-2xs text-danger-fg">Enter a number above 0</p>
            ) : (
                trimmed === "" && <p className="text-2xs text-fg-muted">Enter a target to grade against it</p>
            )}
        </div>
    );
}
