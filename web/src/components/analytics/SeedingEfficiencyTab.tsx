import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { rangeLabel as formatRangeLabel } from "../../utils/ranges";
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

type Filter = "all" | "top" | "low";
type SortColumn = "rank" | "name" | "seedsize" | "upload" | "bonus" | "buffer";

const FILTER_PARAM = oneOfParam<Filter>(["all", "top", "low"]);
const SORT_PARAM = oneOfParam<SortColumn>(["rank", "name", "seedsize", "upload", "bonus", "buffer"]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const SORT_KEY = storageKey("analytics", "efficiency_sort");
const DIR_KEY = storageKey("analytics", "efficiency_dir");

const GRADE_CLASSES: Record<EfficiencyGrade, string> = {
    "A+": "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    A: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30",
    B: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30",
    C: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
    F: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
};

const BADGE_COLORS: Record<EfficiencyBadge["kind"], string> = {
    top_upload: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/50 dark:text-emerald-400 dark:ring-emerald-500/30",
    top_bonus: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-950/50 dark:text-amber-400 dark:ring-amber-500/30",
    top_buffer: "bg-sky-50 text-sky-700 ring-sky-600/20 dark:bg-sky-950/50 dark:text-sky-400 dark:ring-sky-500/30",
    low_yield: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/50 dark:text-rose-400 dark:ring-rose-500/30",
};

// One icon per ranking, used on the cards, the badges and the key so they
// read as one set.
const RANK_ICONS = {
    top_upload: <UploadArrowIcon strokeWidth={2.5} />,
    top_bonus: <CoinIcon />,
    top_buffer: <BufferIcon strokeWidth={2.2} />,
} as const;
const RANK_ICON_COLORS = {
    top_upload: "text-emerald-600 dark:text-emerald-400",
    top_bonus: "text-amber-600 dark:text-amber-400",
    top_buffer: "text-sky-600 dark:text-sky-400",
} as const;

const isTop = (m: EfficiencyMetric) => m.badges.some((b) => b.kind !== "low_yield");
const isLow = (m: EfficiencyMetric) => m.badges.some((b) => b.kind === "low_yield");

function formatMultiple(relative: number): string {
    return `${relative >= 10 ? relative.toFixed(0) : relative.toFixed(1)}×`;
}

export function SeedingEfficiencyTab({ trackersWithStats, range = "1w" }: SeedingEfficiencyTabProps) {
    const { settings } = useSettings();
    const units = settings.unitSystem;
    const combined = settings.combineBonusAndBuffer;
    const unit = units === "decimal" ? "TB" : "TiB";
    const isCurrent = range === "all";
    const rangeText = isCurrent ? "since tracking began" : `over ${range ? formatRangeLabel(range) : "the custom range"}`;

    // Kept in the URL; the sort is also remembered between visits.
    const [filter, setFilter] = useUrlState("category", FILTER_PARAM, "all");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [sortColumn, setSortColumn] = useUrlState("sort", SORT_PARAM, "rank", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "asc", { remember: DIR_KEY });

    const result = useMemo(
        () => calculateSeedingEfficiency(trackersWithStats, { combineBonusAndBuffer: combined, unitSystem: units }),
        [trackersWithStats, combined, units]
    );
    const { metrics, untracked, median } = result;
    const hasBonus = metrics.some((m) => m.bonusBuffer != null);

    const rate = (bytes: number | null) => (bytes == null ? "—" : `${bytesToString(bytes, units)} / ${unit} / day`);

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
                return `${place(b.rank)} for buffer gained: +${bytesToString(m.bufferDelta ?? 0, units)}, ${rangeText}`;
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
    const topCount = metrics.filter(isTop).length;
    const places = badgePlaces(metrics.filter((m) => m.rate != null).length);
    const badgePlacesNote = places > 1 ? `Top ${places} in each, numbered by place` : "Highest tracker in each";

    const tableData = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        // Search narrows the table. A filter doesn't: its trackers move to
        // the top and the rest stay below, dimmed, so the table keeps its size.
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
                    return m.bufferDelta;
                case "name":
                    return null;
            }
        };
        const dir = sortDirection === "asc" ? 1 : -1;
        const sorted = [...list].sort((a, b) => {
            if (sortColumn === "name") return dir * a.tracker.name.localeCompare(b.tracker.name);
            const va = value(a);
            const vb = value(b);
            if (va == null || vb == null) return va == null ? (vb == null ? 0 : 1) : -1;
            return dir * (va - vb) || a.tracker.name.localeCompare(b.tracker.name);
        });
        const matches = (m: EfficiencyMetric) => filter === "all" || (filter === "top" ? isTop(m) : isLow(m));
        const highlighted = sorted.filter(matches);
        return { rows: [...highlighted, ...sorted.filter((m) => !matches(m))], highlightedCount: highlighted.length };
    }, [metrics, filter, searchQuery, sortColumn, sortDirection]);
    const columnCount = hasBonus ? 7 : 6;

    const handleSort = (col: SortColumn) => {
        const next = nextSort({ field: sortColumn, direction: sortDirection }, col, ["name", "rank"]);
        setSortColumn(next.field);
        setSortDirection(next.direction);
    };

    const filterOptions: { value: Filter; label: string; title: string }[] = [
        { value: "all", label: `All (${metrics.length})`, title: "Every tracker that reports a seed size" },
        { value: "top", label: `Top (${topCount})`, title: "Trackers leading a ranking" },
        { value: "low", label: `Low yield (${lowYield.length})`, title: "Under a quarter of the median" },
    ];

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
                    value={topBuffer ? `+${bytesToString(topBuffer.bufferDelta ?? 0, units)}` : "—"}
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
                    title="Show these trackers in the table"
                    onClick={lowYield.length > 0 ? () => setFilter(filter === "low" ? "all" : "low") : undefined}
                    isPressed={filter === "low"}
                />
            </div>

            <SectionCard
                className="overflow-hidden"
                title="Seeding efficiency"
                subtitle={`Upload${combined ? " and bonus" : ""} earned per ${unit} seeded per day, ${rangeText}. Grades compare each tracker with the median of your trackers.`}
                actions={
                    <>
                        <RangePills presets={filterOptions} value={filter} onChange={setFilter} />
                        <div className="relative w-full sm:w-56">
                            <input
                                type="text"
                                placeholder="Filter trackers…"
                                aria-label="Filter trackers"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className={`${inputClass("sm")} w-full pl-8`}
                            />
                            <SearchIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2" />
                        </div>
                    </>
                }
            >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500 dark:text-slate-400">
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
                    <span className="text-slate-400 dark:text-slate-500">
                        {badgePlacesNote}
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                        Median: <span className="font-semibold text-slate-700 dark:text-slate-200">{rate(median)}</span>
                    </span>
                    <span>
                        {GRADE_BANDS.map((b) => `${b.grade} ≥ ${b.atLeast}×`).join(" · ")} · F below
                    </span>
                </div>

                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider select-none">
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
                                {header("upload", "Upload", `Uploaded ${rangeText}, and per ${unit} seeded per day`)}
                                {hasBonus && header("bonus", "Bonus Buffer", `Bonus points earned ${rangeText} as upload buffer, and per ${unit} seeded per day`)}
                                {header("buffer", "Buffer Gained", `Upload minus download${combined ? ", plus bonus buffer" : ""}, ${rangeText}`)}
                                <th scope="col" className="py-3 px-3 pr-6 sm:pr-7 text-center w-20 whitespace-nowrap">
                                    Grade
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {filter !== "all" && tableData.highlightedCount === 0 && tableData.rows.length > 0 && (
                                <tr>
                                    <td colSpan={columnCount} className="py-4 text-center text-slate-400 dark:text-slate-500">
                                        No trackers in this group.
                                    </td>
                                </tr>
                            )}
                            {tableData.rows.length > 0 ? (
                                tableData.rows.map((m, index) => {
                                    const high = m.relative != null && m.relative >= 1.5;
                                    const low = isLow(m);
                                    const dimmed = index >= tableData.highlightedCount;
                                    return (
                                        <Fragment key={m.tracker.id}>
                                        {filter !== "all" && index === tableData.highlightedCount && (
                                            <tr>
                                                <td
                                                    colSpan={columnCount}
                                                    className="pt-4 pb-1.5 px-6 sm:px-7 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500"
                                                >
                                                    Other trackers
                                                </td>
                                            </tr>
                                        )}
                                        <tr
                                            className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition ${
                                                dimmed ? "opacity-50 hover:opacity-100" : ""
                                            }`}
                                        >
                                            <td className="py-3.5 pl-6 sm:pl-7 pr-3 font-mono font-bold text-slate-400 dark:text-slate-500">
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
                                                        <div className="font-bold text-slate-900 dark:text-slate-100 text-sm group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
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

                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-bold text-slate-800 dark:text-slate-200">{bytesToString(m.seedsize, units)}</div>
                                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                                    {m.seedingCount != null ? `${m.seedingCount.toLocaleString()} torrents` : "—"}
                                                </div>
                                            </td>

                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                                    {m.uploadDelta != null && m.uploadDelta > 0 ? `+${bytesToString(m.uploadDelta, units)}` : "0 B"}
                                                </div>
                                                <div
                                                    className={`text-[11px] ${
                                                        !combined && high
                                                            ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                                            : !combined && low
                                                            ? "text-rose-600 dark:text-rose-400 font-semibold"
                                                            : "text-slate-400 dark:text-slate-500"
                                                    }`}
                                                >
                                                    {rate(m.uploadRate)}
                                                </div>
                                            </td>

                                            {hasBonus && (
                                                <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                    <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                                        {m.bonusBuffer != null && m.bonusBuffer > 0
                                                            ? `+${bytesToString(m.bonusBuffer, units)}`
                                                            : m.bpDelta != null && m.bpDelta > 0
                                                            ? `+${Math.round(m.bpDelta).toLocaleString()} BP`
                                                            : "—"}
                                                    </div>
                                                    <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                                        {m.bonusBuffer != null ? rate(m.bonusRate) : "No conversion rate"}
                                                    </div>
                                                </td>
                                            )}

                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div
                                                    className={`font-mono font-black ${
                                                        m.bufferDelta == null || m.bufferDelta === 0
                                                            ? "text-slate-800 dark:text-slate-200"
                                                            : m.bufferDelta > 0
                                                            ? "text-emerald-600 dark:text-emerald-400"
                                                            : "text-rose-600 dark:text-rose-400"
                                                    }`}
                                                >
                                                    {m.bufferDelta == null
                                                        ? "—"
                                                        : `${m.bufferDelta > 0 ? "+" : m.bufferDelta < 0 ? "-" : ""}${bytesToString(Math.abs(m.bufferDelta), units)}`}
                                                </div>
                                                {combined && (
                                                    <div
                                                        className={`text-[11px] ${
                                                            high
                                                                ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                                                : low
                                                                ? "text-rose-600 dark:text-rose-400 font-semibold"
                                                                : "text-slate-400 dark:text-slate-500"
                                                        }`}
                                                        title="Upload plus bonus, per seeded unit per day: the rate the grade uses"
                                                    >
                                                        {rate(m.rate)}
                                                    </div>
                                                )}
                                            </td>

                                            <td className="py-3.5 px-3 pr-6 sm:pr-7 text-center whitespace-nowrap" title={gradeTitle(m)}>
                                                {m.grade ? (
                                                    <>
                                                        <span className={`inline-block font-black text-xs px-2.5 py-1 rounded-lg border ${GRADE_CLASSES[m.grade]}`}>
                                                            {m.grade}
                                                        </span>
                                                        {m.relative != null && (
                                                            <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 tabular-nums">
                                                                {formatMultiple(m.relative)} median
                                                            </div>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span className="text-slate-400 dark:text-slate-500">—</span>
                                                )}
                                            </td>
                                        </tr>
                                        </Fragment>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan={columnCount} className="py-8 text-center text-slate-400 dark:text-slate-500">
                                        {metrics.length === 0 ? "No active tracker reports a seed size." : "No trackers match your search."}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>

                    {untracked.length > 0 && (
                        <p className="px-6 sm:px-7 py-4 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">Not included:</span>{" "}
                            {untracked.map((t) => t.name).join(", ")} {untracked.length === 1 ? "doesn't" : "don't"} report a seed size.
                        </p>
                    )}
                </div>
            </SectionCard>
        </div>
    );
}
