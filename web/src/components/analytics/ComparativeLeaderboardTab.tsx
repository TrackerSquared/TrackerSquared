import { Fragment, useMemo, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import {
    bytesToString,
    formatBuffer,
    formatRatio,
    formatDeltaBytes,
    formatDeltaNumber,
    formatRelativeTime,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { calculateHeadToHead } from "../../api/analytics";
import { calculateReserveBuffer, calculateEffectiveBuffer } from "../../utils/bonusConversion";
import { TrackerSelect } from "../common/TrackerSelect";
import { RangePills } from "../common/RangePills";
import { SortableHeader } from "../common/SortableHeader";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { rangeLabel as formatRangeLabel } from "../../utils/ranges";
import { nextSort } from "../../utils/tableSort";
import { useUrlState } from "../../hooks/useUrlState";
import { intParam, oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { SearchIcon } from "../ui/icons";
import { SectionCard } from "../ui/SectionCard";
import { inputClass } from "../ui/formStyles";

type TableView = "overview" | "bandwidth" | "storage";
type SortField =
    | "name"
    | "buffer"
    | "effectiveBuffer"
    | "ratio"
    | "upload"
    | "download"
    | "seedsize"
    | "seeding"
    | "bonus_points"
    | "tokens"
    | "last_sync";

const VIEW_OPTIONS: { value: TableView; label: string; title: string }[] = [
    { value: "overview", label: "Overview", title: "Buffer, ratio, transfer, bonus points and tokens" },
    { value: "bandwidth", label: "Bandwidth", title: "Buffer, ratio and transfer" },
    { value: "storage", label: "Storage", title: "Seed size and torrents" },
];

const PRESET_PARAM = oneOfParam<TableView>(["overview", "bandwidth", "storage"]);
const SORT_PARAM = oneOfParam<SortField>([
    "name", "buffer", "effectiveBuffer", "ratio", "upload", "download",
    "seedsize", "seeding", "bonus_points", "tokens", "last_sync",
]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const TRACKER_PARAM = intParam({ min: 1 });
const SORT_KEY = storageKey("analytics", "comparative_sort");
const DIR_KEY = storageKey("analytics", "comparative_dir");

// A tracker that uploads with nothing downloaded ranks above any real ratio.
const INFINITE_RATIO = 999;

function ratioValue(up: number, down: number): number {
    if (down > 0) return up / down;
    return up > 0 ? INFINITE_RATIO : 0;
}

const POSITIVE = "text-emerald-700 dark:text-emerald-400";
const NEGATIVE = "text-rose-600 dark:text-rose-400";
const PLAIN = "text-slate-800 dark:text-slate-200";

// Everything a row shows, worked out once per tracker for sorting and display.
interface Row {
    tws: TrackerWithStats;
    up: number | null;
    down: number | null;
    buffer: number;
    ratio: number;
    ratioText: string;
    upDelta: number | null;
    downDelta: number | null;
    bufferDelta: number;
    periodRatio: number;
    periodRatioText: string;
    effBuffer: number;
    bonusReserve: number;
    seedsize: number | null;
    seedsizeDelta: number | null;
    seeding: number | null;
    seedingDelta: number | null;
    bonusPoints: number | null;
    bonusPointsDelta: number | null;
    tokens: number | null;
    lastSync: number;
}

function buildRow(tws: TrackerWithStats): Row {
    const { tracker, stats } = tws;
    const cur = stats?.current;
    const delta = stats?.delta;
    const up = cur?.upload ?? null;
    const down = cur?.download ?? null;
    const buffer = (up ?? 0) - (down ?? 0);
    const upDelta = delta?.upload ?? null;
    const downDelta = delta?.download ?? null;
    const conversion = tracker.definition?.bonus_conversion?.upload;
    const bonusPoints = cur?.bonus_points ?? null;
    return {
        tws,
        up,
        down,
        buffer,
        ratio: ratioValue(up ?? 0, down ?? 0),
        ratioText: formatRatio(up ?? 0, down ?? 0).text,
        upDelta,
        downDelta,
        bufferDelta: (upDelta ?? 0) - (downDelta ?? 0),
        periodRatio: ratioValue(upDelta ?? 0, downDelta ?? 0),
        periodRatioText: !upDelta && !downDelta ? "—" : formatRatio(upDelta ?? 0, downDelta ?? 0).text,
        effBuffer: calculateEffectiveBuffer(buffer, bonusPoints, conversion, { upload: up, download: down }) ?? buffer,
        bonusReserve: calculateReserveBuffer(bonusPoints, conversion),
        seedsize: cur?.seedsize ?? null,
        seedsizeDelta: delta?.seedsize ?? null,
        seeding: cur?.seeding ?? null,
        seedingDelta: delta?.seeding ?? null,
        bonusPoints,
        bonusPointsDelta: delta?.bonus_points ?? null,
        tokens: cur?.tokens ?? null,
        lastSync: new Date(tracker.last_sync).getTime() || 0,
    };
}

// A cell's main figure and an optional smaller line under it.
function Cell({ main, mainClass = PLAIN, sub, subClass = "text-slate-400 dark:text-slate-500" }: {
    main: ReactNode;
    mainClass?: string;
    sub?: ReactNode;
    subClass?: string;
}) {
    return (
        <td className="py-3.5 px-3 text-right tabular-nums">
            <div className={`font-bold ${mainClass}`}>{main}</div>
            {sub != null && <div className={`text-[10px] font-medium truncate ${subClass}`}>{sub}</div>}
        </td>
    );
}

interface Column {
    field: SortField;
    label: string;
    views: TableView[];
    sortValue: (r: Row) => number;
    render: (r: Row) => ReactNode;
}

interface ComparativeLeaderboardTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
}

export function ComparativeLeaderboardTab({ trackersWithStats, range = "1w" }: ComparativeLeaderboardTabProps) {
    const { settings } = useSettings();
    const units = settings.unitSystem;
    // "all" is the Current view: latest values, no change over a range.
    const isTimeScoped = range !== "all";
    const rangeLabel = range ? formatRangeLabel(range) : "custom";

    // Kept in the URL; the sort is also remembered between visits.
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [view, setView] = useUrlState("preset", PRESET_PARAM, "overview");
    const [sortField, setSortField] = useUrlState("sort", SORT_PARAM, "buffer", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "desc", { remember: DIR_KEY });

    const activeTrackers = useMemo(() => trackersWithStats.filter((t) => t.tracker.is_active), [trackersWithStats]);

    // The pair being compared is in the URL, so a link shows the same match-up.
    const [trackerAId, setTrackerAId] = useUrlState("a", TRACKER_PARAM, activeTrackers[0]?.tracker.id ?? 0);
    const [trackerBId, setTrackerBId] = useUrlState("b", TRACKER_PARAM, activeTrackers[1]?.tracker.id ?? 0);

    const handleSort = (field: SortField) => {
        const next = nextSort({ field: sortField, direction: sortDirection }, field, ["name"]);
        setSortField(next.field);
        setSortDirection(next.direction);
    };

    // With a range, the transfer columns lead with the change over it and
    // show the current value underneath; Current shows the value alone.
    const columns: Column[] = useMemo(() => {
        const current = (text: string) => (isTimeScoped ? `${text} current` : undefined);
        return [
            {
                field: "buffer",
                label: isTimeScoped ? `Buffer (${rangeLabel})` : "Buffer",
                views: ["overview", "bandwidth"],
                sortValue: (r) => (isTimeScoped ? r.bufferDelta : r.buffer),
                render: (r) => {
                    if (!isTimeScoped) {
                        return <Cell main={formatBuffer(r.buffer, units)} mainClass={r.buffer >= 0 ? PLAIN : NEGATIVE} />;
                    }
                    const d = formatDeltaBytes(r.bufferDelta, units);
                    return (
                        <Cell
                            main={d.text}
                            mainClass={d.isPositive ? POSITIVE : d.isNegative ? NEGATIVE : PLAIN}
                            sub={current(formatBuffer(r.buffer, units))}
                        />
                    );
                },
            },
            {
                field: "ratio",
                label: isTimeScoped ? `Ratio (${rangeLabel})` : "Ratio",
                views: ["overview", "bandwidth"],
                sortValue: (r) => (isTimeScoped ? r.periodRatio : r.ratio),
                render: (r) => <Cell main={isTimeScoped ? r.periodRatioText : r.ratioText} sub={current(r.ratioText)} />,
            },
            {
                field: "upload",
                label: isTimeScoped ? `Upload (${rangeLabel})` : "Upload",
                views: ["overview", "bandwidth"],
                sortValue: (r) => (isTimeScoped ? r.upDelta : r.up) ?? 0,
                render: (r) => {
                    const total = r.up != null ? bytesToString(r.up, units) : "—";
                    if (!isTimeScoped) return <Cell main={total} />;
                    const d = formatDeltaBytes(r.upDelta, units);
                    return <Cell main={d.text} mainClass={d.isPositive ? POSITIVE : PLAIN} sub={current(total)} />;
                },
            },
            {
                field: "download",
                label: isTimeScoped ? `Download (${rangeLabel})` : "Download",
                views: ["overview", "bandwidth"],
                sortValue: (r) => (isTimeScoped ? r.downDelta : r.down) ?? 0,
                render: (r) => {
                    const total = r.down != null ? bytesToString(r.down, units) : "—";
                    if (!isTimeScoped) return <Cell main={total} />;
                    const d = formatDeltaBytes(r.downDelta, units);
                    return (
                        <Cell
                            main={d.text}
                            mainClass={d.isPositive ? "text-indigo-700 dark:text-indigo-400" : PLAIN}
                            sub={current(total)}
                        />
                    );
                },
            },
            {
                field: "effectiveBuffer",
                label: "Effective Buffer",
                views: ["overview"],
                sortValue: (r) => r.effBuffer,
                render: (r) => (
                    <Cell
                        main={formatBuffer(r.effBuffer, units)}
                        mainClass={r.effBuffer >= 0 ? PLAIN : NEGATIVE}
                        sub={r.bonusReserve > 0 ? `+${bytesToString(r.bonusReserve, units)} from bonus` : undefined}
                        subClass="text-amber-600 dark:text-amber-400"
                    />
                ),
            },
            {
                field: "seedsize",
                label: "Seed Size",
                views: ["storage"],
                sortValue: (r) => r.seedsize ?? 0,
                render: (r) => (
                    <Cell
                        main={r.seedsize != null ? bytesToString(r.seedsize, units) : "—"}
                        sub={isTimeScoped && r.seedsizeDelta ? `${formatDeltaBytes(r.seedsizeDelta, units).text} (${rangeLabel})` : undefined}
                    />
                ),
            },
            {
                field: "seeding",
                label: "Torrents",
                views: ["storage"],
                sortValue: (r) => r.seeding ?? 0,
                render: (r) => (
                    <Cell
                        main={r.seeding != null ? r.seeding.toLocaleString() : "—"}
                        sub={isTimeScoped && r.seedingDelta ? `${formatDeltaNumber(r.seedingDelta).text} (${rangeLabel})` : undefined}
                    />
                ),
            },
            {
                field: "bonus_points",
                label: "Bonus Points",
                views: ["overview"],
                sortValue: (r) => r.bonusPoints ?? 0,
                render: (r) => (
                    <Cell
                        main={r.bonusPoints != null ? Math.round(r.bonusPoints).toLocaleString() : "—"}
                        mainClass="text-amber-700 dark:text-amber-400"
                        sub={
                            isTimeScoped && r.bonusPointsDelta
                                ? `${formatDeltaNumber(Math.round(r.bonusPointsDelta)).text} (${rangeLabel})`
                                : undefined
                        }
                        subClass="text-amber-600/70 dark:text-amber-400/70"
                    />
                ),
            },
            {
                field: "tokens",
                label: "Tokens",
                views: ["overview"],
                sortValue: (r) => r.tokens ?? 0,
                render: (r) => (
                    <Cell main={r.tokens != null ? r.tokens.toLocaleString() : "—"} mainClass="text-indigo-700 dark:text-indigo-400" />
                ),
            },
            {
                field: "last_sync",
                label: "Last Sync",
                views: ["overview", "bandwidth", "storage"],
                sortValue: (r) => r.lastSync,
                render: (r) => (
                    <td className="py-3.5 px-4 text-right text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                        {formatRelativeTime(r.tws.tracker.last_sync)}
                    </td>
                ),
            },
        ];
    }, [isTimeScoped, rangeLabel, units]);

    const visibleColumns = columns.filter((c) => c.views.includes(view));

    const rows = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        const list = activeTrackers
            .filter(({ tracker }) => !q || tracker.name.toLowerCase().includes(q) || trackerLabel(tracker).toLowerCase().includes(q))
            .map(buildRow);
        const column = columns.find((c) => c.field === sortField);
        list.sort((a, b) => {
            const diff = column
                ? column.sortValue(a) - column.sortValue(b)
                : a.tws.tracker.name.localeCompare(b.tws.tracker.name);
            return sortDirection === "desc" ? -diff : diff;
        });
        return list;
    }, [activeTrackers, searchQuery, columns, sortField, sortDirection]);

    // Head to head, falling back to the first two trackers while the pair
    // in the URL is missing or the same tracker twice.
    const resolvedTrackerAId = trackerAId && activeTrackers.some((t) => t.tracker.id === trackerAId)
        ? trackerAId
        : (activeTrackers[0]?.tracker.id ?? 0);
    const resolvedTrackerBId = trackerBId && activeTrackers.some((t) => t.tracker.id === trackerBId && t.tracker.id !== resolvedTrackerAId)
        ? trackerBId
        : (activeTrackers.find((t) => t.tracker.id !== resolvedTrackerAId)?.tracker.id ?? 0);

    const trackerA = activeTrackers.find((t) => t.tracker.id === resolvedTrackerAId);
    const trackerB = activeTrackers.find((t) => t.tracker.id === resolvedTrackerBId);

    // Every row compares latest values except "Upload over range", which only
    // means something with a range selected.
    const duelResults = useMemo(() => {
        if (!trackerA || !trackerB) return null;
        return calculateHeadToHead(trackerA, trackerB, units)
            .filter((m) => isTimeScoped || m.key !== "velocity")
            .map((m) => (m.key === "velocity" ? { ...m, label: `Upload (${rangeLabel})` } : m));
    }, [trackerA, trackerB, units, isTimeScoped, rangeLabel]);

    const duelScore = useMemo(() => {
        const score = { winsA: 0, winsB: 0, ties: 0 };
        duelResults?.forEach((r) => {
            if (r.winner === "A") score.winsA++;
            else if (r.winner === "B") score.winsB++;
            else if (r.winner === "tie") score.ties++;
        });
        return score;
    }, [duelResults]);

    const selectItems = (disabledId: number) =>
        activeTrackers.map(({ tracker }) => ({
            value: tracker.id,
            name: tracker.name,
            slug: tracker.slug,
            label: tracker.definition?.abbr,
            disabled: tracker.id === disabledId,
        }));

    return (
        <div className="space-y-6">
            <SectionCard
                className="overflow-hidden"
                title="Leaderboard"
                subtitle={isTimeScoped ? `Change over ${rangeLabel}, with current values underneath` : "Latest values"}
                actions={
                    <>
                        <RangePills presets={VIEW_OPTIONS} value={view} onChange={setView} />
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
                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-slate-100 dark:border-slate-800 text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider select-none">
                                <SortableHeader
                                    field="name"
                                    label="Tracker"
                                    sortField={sortField}
                                    sortDirection={sortDirection}
                                    onSort={handleSort}
                                    className="pl-6 sm:pl-7"
                                />
                                {visibleColumns.map((c) => (
                                    <SortableHeader
                                        key={c.field}
                                        field={c.field}
                                        label={c.label}
                                        sortField={sortField}
                                        sortDirection={sortDirection}
                                        onSort={handleSort}
                                        align="right"
                                        className={c.field === "last_sync" ? "pr-6 sm:pr-7" : ""}
                                    />
                                ))}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={visibleColumns.length + 1} className="py-8 text-center text-slate-400 dark:text-slate-500">
                                        No active trackers match your filter.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((r) => {
                                    const { tracker } = r.tws;
                                    const label = trackerLabel(tracker);
                                    return (
                                        <tr key={tracker.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                                            <td className="py-3.5 pl-6 sm:pl-7 pr-3">
                                                <Link to={trackerPath(tracker)} className="group flex items-center gap-2.5 min-w-0">
                                                    <TrackerAvatar
                                                        slug={tracker.slug}
                                                        label={tracker.definition?.abbr}
                                                        name={tracker.name}
                                                        size="sm"
                                                        className="rounded-lg shadow-2xs"
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                                                            {tracker.name}
                                                        </div>
                                                        {label !== tracker.name && (
                                                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">{label}</div>
                                                        )}
                                                    </div>
                                                </Link>
                                            </td>
                                            {visibleColumns.map((c) => (
                                                <Fragment key={c.field}>{c.render(r)}</Fragment>
                                            ))}
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </SectionCard>

            <SectionCard
                title="Head-to-head"
                subtitle={isTimeScoped ? `Latest values, plus upload over ${rangeLabel}` : "Latest values"}
                actions={
                    trackerA && trackerB && duelResults && (
                        <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
                            <span className="text-blue-600 dark:text-blue-400">{trackerLabel(trackerA.tracker)} ({duelScore.winsA})</span>
                            <span className="text-slate-400 dark:text-slate-500">vs</span>
                            <span className="text-purple-600 dark:text-purple-400">{trackerLabel(trackerB.tracker)} ({duelScore.winsB})</span>
                            {duelScore.ties > 0 && (
                                <span className="text-slate-400 dark:text-slate-500">
                                    {duelScore.ties} {duelScore.ties === 1 ? "tie" : "ties"}
                                </span>
                            )}
                        </div>
                    )
                }
            >
                {activeTrackers.length < 2 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">Comparing needs at least two active trackers.</p>
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 space-y-2">
                                <span className="text-xs font-bold text-blue-900 dark:text-blue-300 block">Tracker A</span>
                                <TrackerSelect
                                    value={resolvedTrackerAId}
                                    onChange={(v) => setTrackerAId(Number(v))}
                                    items={selectItems(resolvedTrackerBId)}
                                    className="w-full"
                                    aria-label="Tracker A"
                                />
                            </div>
                            <div className="p-3.5 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/40 space-y-2">
                                <span className="text-xs font-bold text-purple-900 dark:text-purple-300 block">Tracker B</span>
                                <TrackerSelect
                                    value={resolvedTrackerBId}
                                    onChange={(v) => setTrackerBId(Number(v))}
                                    items={selectItems(resolvedTrackerAId)}
                                    className="w-full"
                                    aria-label="Tracker B"
                                />
                            </div>
                        </div>

                        {duelResults && (
                            <div className="space-y-2">
                                {duelResults.map((m) => (
                                    <div
                                        key={m.key}
                                        className="grid grid-cols-12 items-center p-3 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/30 dark:bg-slate-800/20 text-xs"
                                    >
                                        <div className="col-span-4 flex items-center gap-2 min-w-0">
                                            {m.winner === "A" && <WinChip />}
                                            <span className={`truncate tabular-nums ${m.winner === "A" ? "font-black text-slate-900 dark:text-slate-100" : "font-bold text-slate-600 dark:text-slate-400"}`}>
                                                {m.textA}
                                            </span>
                                        </div>
                                        <div className="col-span-4 text-center font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                                            {m.label}
                                        </div>
                                        <div className="col-span-4 flex items-center justify-end gap-2 text-right min-w-0">
                                            <span className={`truncate tabular-nums ${m.winner === "B" ? "font-black text-slate-900 dark:text-slate-100" : "font-bold text-slate-600 dark:text-slate-400"}`}>
                                                {m.textB}
                                            </span>
                                            {m.winner === "B" && <WinChip />}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                )}
            </SectionCard>
        </div>
    );
}

function WinChip() {
    return (
        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 shrink-0">
            Higher
        </span>
    );
}
