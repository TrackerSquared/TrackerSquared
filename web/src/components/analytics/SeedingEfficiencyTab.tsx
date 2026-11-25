import { useMemo } from "react";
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
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { RangePills } from "../common/RangePills";
import { SortableHeader } from "../common/SortableHeader";
import { CHIP_CLASS } from "../ui/chipStyles";
import { BufferIcon, CoinIcon, SearchIcon, UploadArrowIcon } from "../ui/icons";
import { SectionCard } from "../ui/SectionCard";
import { StatCard } from "../ui/StatCard";
import { inputClass } from "../ui/formStyles";

interface SeedingEfficiencyTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
}

// Earnings per size unit seeded per day, or over the whole range as a
// percentage of seed size.
type View = "rate" | "share";
type SortColumn = "rank" | "name" | "seedsize" | "upload" | "bonus" | "buffer";

const SORT_PARAM = oneOfParam<SortColumn>(["rank", "name", "seedsize", "upload", "bonus", "buffer"]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const VIEW_PARAM = oneOfParam<View>(["rate", "share"]);
const VIEW_KEY = storageKey("analytics", "efficiency_view");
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

// A tracker counts as covering the range when it has at least this share
// of its days; data points don't land exactly on the range's edges.
const FULL_COVERAGE = 0.9;

export function SeedingEfficiencyTab({ trackersWithStats, range = "1w" }: SeedingEfficiencyTabProps) {
    const { settings } = useSettings();
    const units = settings.unitSystem;
    const combined = settings.combineBonusAndBuffer;
    const unit = units === "decimal" ? "TB" : "TiB";
    const isCurrent = range === "all";
    const rangeText = isCurrent ? "since tracking began" : `over ${range ? formatRangeLabel(range) : "the custom range"}`;

    // Kept in the URL; the sort and view are also remembered between visits.
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [sortColumn, setSortColumn] = useUrlState("sort", SORT_PARAM, "rank", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "asc", { remember: DIR_KEY });
    const [view, setView] = useUrlState("view", VIEW_PARAM, "rate", { remember: VIEW_KEY });
    const isShare = view === "share";

    const result = useMemo(
        () => calculateSeedingEfficiency(trackersWithStats, { combineBonusAndBuffer: combined, unitSystem: units }),
        [trackersWithStats, combined, units]
    );
    const { metrics, untracked, median, medianShare } = result;
    const hasBonus = metrics.some((m) => m.bonusBuffer != null);

    const signed = (bytes: number) =>
        `${bytes > 0 ? "+" : bytes < 0 ? "-" : ""}${bytesToString(Math.abs(bytes), units)}`;
    const rate = (bytes: number | null) => (bytes == null ? "—" : `${bytesToString(bytes, units)} / ${unit} / day`);
    const share = (percent: number | null) => (percent == null ? "—" : `${formatPercent(percent)} of seed size`);
    // The line under each earnings figure, in the chosen view.
    const earned = (rateValue: number | null, shareValue: number | null) => (isShare ? share(shareValue) : rate(rateValue));
    const perText = isShare ? `as a share of seed size, ${rangeText}` : `per ${unit} seeded per day`;

    // Days a tracker needs to cover the range: the range's length, or for
    // Current, the longest any tracker has been tracked.
    const fullDays = presetRangeDays(range) ?? Math.max(0, ...metrics.map((m) => m.days));
    const partialDays = (m: EfficiencyMetric) => fullDays > 0 && m.days < fullDays * FULL_COVERAGE;
    const coverageText = (m: EfficiencyMetric) => {
        if (fullDays < 2) return `${Math.round(m.days * 24)}h of ${Math.round(fullDays * 24)}h`;
        const have = m.days < 1 ? `${Math.round(m.days * 24)}h` : `${Math.round(m.days)}`;
        return `${have} of ${Math.round(fullDays)} days`;
    };

    const rankingNames = {
        top_upload: `Top upload per ${unit} per day`,
        top_bonus: `Top bonus per ${unit} per day`,
        top_buffer: "Most buffer gained",
    } as const;

    const place = (rank: number) => (rank === 1 ? "Highest" : `${rank === 2 ? "2nd" : "3rd"} highest`);

    const badgeTitle = (b: EfficiencyBadge, m: EfficiencyMetric): string => {
        switch (b.kind) {
            case "top_upload":
                return `${place(b.rank)} for upload per ${unit}: ${rate(m.uploadRate)}, ${rangeText}`;
            case "top_bonus":
                return `${place(b.rank)} for bonus per ${unit}: ${rate(m.bonusRate)}, ${rangeText}`;
            case "top_buffer":
                return `${place(b.rank)} for buffer gained: ${signed(m.bufferGained ?? 0)}, ${rangeText}`;
            case "low_yield":
                return `Under a quarter of the median ${combined ? "upload and bonus" : "upload"} per ${unit}`;
        }
    };

    const gradeTitle = (m: EfficiencyMetric): string => {
        if (m.rate == null) return "Not enough data in this range";
        if (m.grade == null) return "Needs at least two trackers to compare";
        if (m.relative == null) return "Nothing earned";
        return `${rate(m.rate)}, ${formatMultiple(m.relative)} the median of ${rate(median)}`;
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
                    return isShare ? m.uploadShare : m.uploadRate;
                case "bonus":
                    return isShare ? m.bonusShare : m.bonusRate;
                case "buffer":
                    return m.bufferGained;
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
    }, [metrics, searchQuery, sortColumn, sortDirection, isShare]);
    const columnCount = 5 + (hasBonus ? 1 : 0) + (combined ? 1 : 0);

    const seedsizeTitle = (m: EfficiencyMetric) =>
        m.seedsizeAveraged
            ? `Averaged with the start of the range: ${bytesToString(m.averageSeedsize, units)}. Rates are per this.`
            : "No seed size at the start of the range, so rates are per the current one.";
    const netTitle = (m: EfficiencyMetric) =>
        m.downloadDelta == null || m.netBuffer == null
            ? `No download data ${rangeText}`
            : `Downloaded ${bytesToString(m.downloadDelta, units)} · Net ${signed(m.netBuffer)}, ${rangeText}`;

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
                    label={`Top upload / ${unit} / day`}
                    icon={<span className={RANK_ICON_COLORS.top_upload}>{RANK_ICONS.top_upload}</span>}
                    value={topUpload ? bytesToString(topUpload.uploadRate ?? 0, units) : "—"}
                    detail={topUpload?.tracker.name ?? "Nothing uploaded in this range"}
                />
                {hasBonus && (
                    <StatCard
                        label={`Top bonus / ${unit} / day`}
                        icon={<span className={RANK_ICON_COLORS.top_bonus}>{RANK_ICONS.top_bonus}</span>}
                        value={topBonus ? bytesToString(topBonus.bonusRate ?? 0, units) : "—"}
                        detail={topBonus?.tracker.name ?? "No bonus earned in this range"}
                    />
                )}
                <StatCard
                    label="Most buffer gained"
                    icon={<span className={RANK_ICON_COLORS.top_buffer}>{RANK_ICONS.top_buffer}</span>}
                    value={topBuffer ? signed(topBuffer.bufferGained ?? 0) : "—"}
                    detail={topBuffer ? `${topBuffer.tracker.name}, ${rangeText}` : "No buffer gained in this range"}
                />
                <StatCard
                    label="Seed size on low yield"
                    value={bytesToString(lowYieldSize, units)}
                    tone={lowYield.length > 0 ? "warn" : "default"}
                    detail={
                        lowYield.length > 0
                            ? `${lowYield.length} ${lowYield.length === 1 ? "tracker" : "trackers"} under ¼ of the median`
                            : "No tracker far below the rest"
                    }
                />
            </div>

            <SectionCard
                className="overflow-hidden"
                title="Seeding efficiency"
                subtitle={`Upload${combined ? " and bonus" : ""} earned ${
                    isShare ? `as a share of average seed size, ${rangeText}` : `per ${unit} seeded per day, ${rangeText}`
                }. Grades compare each tracker's per-day rate with the median of your trackers.`}
                actions={
                    <>
                        <RangePills
                            presets={[
                                { value: "rate", label: `Per ${unit} / day`, title: `Earned per ${unit} seeded per day` },
                                { value: "share", label: "% of seed size", title: `Earned ${rangeText}, as a share of average seed size` },
                            ]}
                            value={view}
                            onChange={setView}
                        />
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
                    <span>
                        Median: <span className="font-semibold text-fg-secondary">{earned(median, medianShare)}</span>
                    </span>
                    <span>
                        {GRADE_BANDS.map((b) => `${b.grade} ≥ ${b.atLeast}×`).join(" · ")} · F below
                    </span>
                </div>

                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-line-subtle text-3xs font-semibold text-fg-subtle uppercase tracking-wider select-none">
                                <SortableHeader
                                    field="rank"
                                    label="#"
                                    sortField={sortColumn}
                                    sortDirection={sortDirection}
                                    onSort={handleSort}
                                    className="pl-6 sm:pl-7 w-12"
                                />
                                {header("name", "Tracker", undefined, "left")}
                                {header("seedsize", "Seed Size")}
                                {header("upload", "Upload", `Uploaded ${rangeText}, and ${perText}`)}
                                {hasBonus && header("bonus", "Bonus Buffer", `Bonus points earned ${rangeText} as upload buffer, and ${perText}`)}
                                {combined &&
                                    header("buffer", "Buffer Gained", `Upload plus bonus buffer, ${rangeText}. Download isn't taken off; hover a value for the net.`)}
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
                                                        {isShare && partialDays(m) && (
                                                            <div
                                                                className="text-3xs text-fg-subtle mt-0.5 tabular-nums"
                                                                title="Has data for less of the range than the others, so its share is lower"
                                                            >
                                                                {coverageText(m)}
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
                                                    {earned(m.uploadRate, m.uploadShare)}
                                                </div>
                                            </td>

                                            {hasBonus && (
                                                <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                    <div className="font-mono font-bold text-warning-fg">
                                                        {m.bonusBuffer != null && m.bonusBuffer > 0
                                                            ? `+${bytesToString(m.bonusBuffer, units)}`
                                                            : m.bpDelta != null && m.bpDelta > 0
                                                            ? `+${Math.round(m.bpDelta).toLocaleString()} BP`
                                                            : "—"}
                                                    </div>
                                                    <div className="text-2xs text-fg-subtle">
                                                        {m.bonusBuffer != null ? earned(m.bonusRate, m.bonusShare) : "No conversion rate"}
                                                    </div>
                                                </td>
                                            )}

                                            {combined && (
                                                <td className="py-3.5 px-3 text-right whitespace-nowrap" title={netTitle(m)}>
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
                                                        title={
                                                            isShare
                                                                ? "Upload plus bonus, as a share of average seed size"
                                                                : "Upload plus bonus, per seeded unit per day: the rate the grade uses"
                                                        }
                                                    >
                                                        {earned(m.rate, m.share)}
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
