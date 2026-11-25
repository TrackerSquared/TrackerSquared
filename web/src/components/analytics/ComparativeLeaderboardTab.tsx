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
import { bufferOf, bufferRatioOf, uploadAsBuffer } from "../../utils/buffer";
import { TrackerSelect } from "../common/TrackerSelect";
import { RangePills } from "../common/RangePills";
import { SortableHeader } from "../common/SortableHeader";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { rangeLabel as formatRangeLabel } from "../../utils/ranges";
import { nextSort } from "../../utils/tableSort";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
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
const TRACKER_PARAM = stringParam;
const SORT_KEY = storageKey("analytics", "comparative_sort");
const DIR_KEY = storageKey("analytics", "comparative_dir");

// A tracker that uploads with nothing downloaded ranks above any real ratio.
const INFINITE_RATIO = 999;

function ratioValue(up: number, down: number): number {
    if (down > 0) return up / down;
    return up > 0 ? INFINITE_RATIO : 0;
}

const POSITIVE = "text-success-strong";
const NEGATIVE = "text-danger-fg";
const PLAIN = "text-fg";

// Everything a row shows, worked out once per tracker for sorting and display.
interface Row {
    tws: TrackerWithStats;
    up: number | null;
    down: number | null;
    // At the tracker's buffer ratio; null when upload or download is unknown.
    buffer: number | null;
    ratio: number;
    ratioText: string;
    upDelta: number | null;
    downDelta: number | null;
    bufferDelta: number | null;
    periodRatio: number;
    periodRatioText: string;
    effBuffer: number | null;
    // Bonus points as buffer, at the best tier.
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
    const bufferRatio = bufferRatioOf(tracker.definition);
    const buffer = bufferOf(up, down, bufferRatio);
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
        bufferDelta: bufferOf(upDelta, downDelta, bufferRatio),
        periodRatio: ratioValue(upDelta ?? 0, downDelta ?? 0),
        periodRatioText: !upDelta && !downDelta ? "—" : formatRatio(upDelta ?? 0, downDelta ?? 0).text,
        effBuffer: calculateEffectiveBuffer(buffer, bonusPoints, conversion, bufferRatio, { upload: up, download: down }),
        bonusReserve: uploadAsBuffer(calculateReserveBuffer(bonusPoints, conversion), bufferRatio),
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
function Cell({ main, mainClass = PLAIN, sub, subClass = "text-fg-subtle" }: {
    main: ReactNode;
    mainClass?: string;
    sub?: ReactNode;
    subClass?: string;
}) {
    return (
        <td className="py-3.5 px-3 text-right tabular-nums">
            <div className={`font-bold ${mainClass}`}>{main}</div>
            {sub != null && <div className={`text-3xs font-medium truncate ${subClass}`}>{sub}</div>}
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
    const [trackerASlug, setTrackerASlug] = useUrlState("a", TRACKER_PARAM, activeTrackers[0]?.tracker.slug ?? "");
    const [trackerBSlug, setTrackerBSlug] = useUrlState("b", TRACKER_PARAM, activeTrackers[1]?.tracker.slug ?? "");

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
                sortValue: (r) => (isTimeScoped ? r.bufferDelta : r.buffer) ?? 0,
                render: (r) => {
                    if (!isTimeScoped) {
                        return <Cell main={formatBuffer(r.buffer, units)} mainClass={r.buffer == null || r.buffer >= 0 ? PLAIN : NEGATIVE} />;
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
                            mainClass={d.isPositive ? "tone-download text-tone-fg" : PLAIN}
                            sub={current(total)}
                        />
                    );
                },
            },
            {
                field: "effectiveBuffer",
                label: "Effective Buffer",
                views: ["overview"],
                sortValue: (r) => r.effBuffer ?? 0,
                render: (r) => (
                    <Cell
                        main={formatBuffer(r.effBuffer, units)}
                        mainClass={r.effBuffer == null || r.effBuffer >= 0 ? PLAIN : NEGATIVE}
                        sub={r.bonusReserve > 0 ? `+${bytesToString(r.bonusReserve, units)} from bonus` : undefined}
                        subClass="text-warning-fg"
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
                        mainClass="text-warning-strong"
                        sub={
                            isTimeScoped && r.bonusPointsDelta
                                ? `${formatDeltaNumber(Math.round(r.bonusPointsDelta)).text} (${rangeLabel})`
                                : undefined
                        }
                        subClass="text-warning-fg/70"
                    />
                ),
            },
            {
                field: "tokens",
                label: "Tokens",
                views: ["overview"],
                sortValue: (r) => r.tokens ?? 0,
                render: (r) => (
                    <Cell main={r.tokens != null ? r.tokens.toLocaleString() : "—"} mainClass="tone-tokens text-tone-fg" />
                ),
            },
            {
                field: "last_sync",
                label: "Last Sync",
                views: ["overview", "bandwidth", "storage"],
                sortValue: (r) => r.lastSync,
                render: (r) => (
                    <td className="py-3.5 px-4 text-right text-2xs text-fg-subtle whitespace-nowrap">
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
    const resolvedTrackerASlug = trackerASlug && activeTrackers.some((t) => t.tracker.slug === trackerASlug)
        ? trackerASlug
        : (activeTrackers[0]?.tracker.slug ?? "");
    const resolvedTrackerBSlug = trackerBSlug && activeTrackers.some((t) => t.tracker.slug === trackerBSlug && t.tracker.slug !== resolvedTrackerASlug)
        ? trackerBSlug
        : (activeTrackers.find((t) => t.tracker.slug !== resolvedTrackerASlug)?.tracker.slug ?? "");

    const trackerA = activeTrackers.find((t) => t.tracker.slug === resolvedTrackerASlug);
    const trackerB = activeTrackers.find((t) => t.tracker.slug === resolvedTrackerBSlug);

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

    const selectItems = (disabledSlug: string) =>
        activeTrackers.map(({ tracker }) => ({
            value: tracker.slug,
            name: tracker.name,
            slug: tracker.slug,
            label: tracker.definition?.abbr,
            disabled: tracker.slug === disabledSlug,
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
                            <SearchIcon className="w-4 h-4 text-fg-subtle absolute left-2.5 top-2" />
                        </div>
                    </>
                }
            >
                <div className="-mx-6 sm:-mx-7 -mb-6 sm:-mb-7 overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-line-subtle text-3xs font-semibold text-fg-subtle uppercase tracking-wider select-none">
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
                        <tbody className="divide-y divide-line-subtle">
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={visibleColumns.length + 1} className="py-8 text-center text-fg-subtle">
                                        No active trackers match your filter.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((r) => {
                                    const { tracker } = r.tws;
                                    const label = trackerLabel(tracker);
                                    return (
                                        <tr key={tracker.slug} className="hover:bg-muted transition-colors">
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
                                                        <div className="font-bold text-fg group-hover:text-accent-fg transition-colors truncate">
                                                            {tracker.name}
                                                        </div>
                                                        {label !== tracker.name && (
                                                            <div className="text-3xs text-fg-subtle font-medium">{label}</div>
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
                        <div className="inline-flex items-center gap-2 px-3 py-1 bg-muted rounded-xl text-xs font-bold">
                            <span className="text-accent-fg">{trackerLabel(trackerA.tracker)} ({duelScore.winsA})</span>
                            <span className="text-fg-subtle">vs</span>
                            <span className="tone-viz-12 text-tone-fg">{trackerLabel(trackerB.tracker)} ({duelScore.winsB})</span>
                            {duelScore.ties > 0 && (
                                <span className="text-fg-subtle">
                                    {duelScore.ties} {duelScore.ties === 1 ? "tie" : "ties"}
                                </span>
                            )}
                        </div>
                    )
                }
            >
                {activeTrackers.length < 2 ? (
                    <p className="text-sm text-fg-muted">Comparing needs at least two active trackers.</p>
                ) : (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="p-3.5 rounded-xl bg-accent-soft/50 border border-accent-line space-y-2">
                                <span className="text-xs font-bold text-accent-strong block">Tracker A</span>
                                <TrackerSelect
                                    value={resolvedTrackerASlug}
                                    onChange={(v) => setTrackerASlug(String(v))}
                                    items={selectItems(resolvedTrackerBSlug)}
                                    className="w-full"
                                    aria-label="Tracker A"
                                />
                            </div>
                            <div className="p-3.5 rounded-xl tone-viz-12 bg-tone-soft/50 border border-tone-line space-y-2">
                                <span className="text-xs font-bold text-tone-fg block">Tracker B</span>
                                <TrackerSelect
                                    value={resolvedTrackerBSlug}
                                    onChange={(v) => setTrackerBSlug(String(v))}
                                    items={selectItems(resolvedTrackerASlug)}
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
                                        className="grid grid-cols-12 items-center p-3 rounded-xl border border-line-subtle bg-well text-xs"
                                    >
                                        <div className="col-span-4 flex items-center gap-2 min-w-0">
                                            {m.winner === "A" && <WinChip />}
                                            <span className={`truncate tabular-nums ${m.winner === "A" ? "font-black text-fg" : "font-bold text-fg-muted"}`}>
                                                {m.textA}
                                            </span>
                                        </div>
                                        <div className="col-span-4 text-center font-bold text-fg-muted uppercase tracking-wider text-3xs">
                                            {m.label}
                                        </div>
                                        <div className="col-span-4 flex items-center justify-end gap-2 text-right min-w-0">
                                            <span className={`truncate tabular-nums ${m.winner === "B" ? "font-black text-fg" : "font-bold text-fg-muted"}`}>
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
        <span className="text-3xs font-black uppercase px-1.5 py-0.5 rounded bg-success-soft text-success-strong border border-success-line shrink-0">
            Higher
        </span>
    );
}
