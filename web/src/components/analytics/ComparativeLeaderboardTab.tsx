import { useMemo } from "react";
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
import { trackerLabel } from "../../utils/trackers";
import { rangeLabel as formatRangeLabel } from "../../utils/ranges";
import { useUrlState } from "../../hooks/useUrlState";
import { intParam, oneOfParam, storageKey, stringParam } from "../../utils/viewState";

type TableViewPreset = "overview" | "bandwidth" | "storage" | "health";
type SortField =
    | "name"
    | "buffer"
    | "effectiveBuffer"
    | "ratio"
    | "upload"
    | "download"
    | "uploadDelta"
    | "downloadDelta"
    | "seedsize"
    | "seeding"
    | "bonus_points"
    | "tokens"
    | "last_sync";

const PRESET_PARAM = oneOfParam<TableViewPreset>(["overview", "bandwidth", "storage", "health"]);
const SORT_PARAM = oneOfParam<SortField>([
    "name", "buffer", "effectiveBuffer", "ratio", "upload", "download", "uploadDelta",
    "downloadDelta", "seedsize", "seeding", "bonus_points", "tokens", "last_sync",
]);
const DIR_PARAM = oneOfParam(["asc", "desc"]);
const TRACKER_PARAM = intParam({ min: 1 });
const SORT_KEY = storageKey("analytics", "comparative_sort");
const DIR_KEY = storageKey("analytics", "comparative_dir");

interface ComparativeLeaderboardTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
}

export function ComparativeLeaderboardTab({
    trackersWithStats,
    range = "1w",
}: ComparativeLeaderboardTabProps) {
    const { settings } = useSettings();
    const isTimeScoped = range !== "all";
    const rangeLabel = formatRangeLabel(range);

    // Table state
    // Kept in the URL; the sort is also remembered between visits.
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [viewPreset, setViewPreset] = useUrlState("preset", PRESET_PARAM, "overview");
    const [sortField, setSortField] = useUrlState("sort", SORT_PARAM, "buffer", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "desc", { remember: DIR_KEY });

    // Head-to-Head state
    const activeTrackers = useMemo(
        () => trackersWithStats.filter((t) => t.tracker.is_active),
        [trackersWithStats]
    );

    // The pair being compared is in the URL, so a link shows the same match-up.
    const [trackerAId, setTrackerAId] = useUrlState("a", TRACKER_PARAM, activeTrackers[0]?.tracker.id ?? 0);
    const [trackerBId, setTrackerBId] = useUrlState("b", TRACKER_PARAM, activeTrackers[1]?.tracker.id ?? 0);

    // Handle sort change
    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDirection(sortDirection === "asc" ? "desc" : "asc");
        } else {
            setSortField(field);
            setSortDirection("desc");
        }
    };

    // Filter and Sort Engine
    const filteredAndSorted = useMemo(() => {
        let list = [...activeTrackers];

        if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            list = list.filter(
                ({ tracker }) =>
                    tracker.name.toLowerCase().includes(q) ||
                    trackerLabel(tracker).toLowerCase().includes(q)
            );
        }

        list.sort((a, b) => {
            const sA = a.stats?.current;
            const sB = b.stats?.current;
            const dA = a.stats?.delta;
            const dB = b.stats?.delta;

            const upA = sA?.upload ?? 0;
            const downA = sA?.download ?? 0;
            const bufferA = upA - downA;

            const upB = sB?.upload ?? 0;
            const downB = sB?.download ?? 0;
            const bufferB = upB - downB;

            const ratioA = downA > 0 ? upA / downA : upA > 0 ? 999 : 0;
            const ratioB = downB > 0 ? upB / downB : upB > 0 ? 999 : 0;

            const upDeltaA = dA?.upload ?? 0;
            const downDeltaA = dA?.download ?? 0;
            const bufferDeltaA = upDeltaA - downDeltaA;
            const ratioDeltaA = downDeltaA > 0 ? upDeltaA / downDeltaA : upDeltaA > 0 ? 999 : 0;

            const upDeltaB = dB?.upload ?? 0;
            const downDeltaB = dB?.download ?? 0;
            const bufferDeltaB = upDeltaB - downDeltaB;
            const ratioDeltaB = downDeltaB > 0 ? upDeltaB / downDeltaB : upDeltaB > 0 ? 999 : 0;

            const effBufferA = calculateEffectiveBuffer(
                bufferA,
                sA?.bonus_points ?? null,
                a.tracker.definition?.bonus_conversion?.upload,
                { upload: upA, download: downA }
            ) ?? bufferA;

            const effBufferB = calculateEffectiveBuffer(
                bufferB,
                sB?.bonus_points ?? null,
                b.tracker.definition?.bonus_conversion?.upload,
                { upload: upB, download: downB }
            ) ?? bufferB;

            let diff = 0;
            switch (sortField) {
                case "name":
                    diff = a.tracker.name.localeCompare(b.tracker.name);
                    break;
                case "effectiveBuffer":
                    diff = effBufferA - effBufferB;
                    break;
                case "buffer":
                    diff = isTimeScoped ? bufferDeltaA - bufferDeltaB : (settings.combineBonusAndBuffer ? effBufferA - effBufferB : bufferA - bufferB);
                    break;
                case "ratio":
                    diff = isTimeScoped ? ratioDeltaA - ratioDeltaB : ratioA - ratioB;
                    break;
                case "upload":
                    diff = isTimeScoped ? upDeltaA - upDeltaB : upA - upB;
                    break;
                case "download":
                    diff = isTimeScoped ? downDeltaA - downDeltaB : downA - downB;
                    break;
                case "uploadDelta":
                    diff = upDeltaA - upDeltaB;
                    break;
                case "downloadDelta":
                    diff = downDeltaA - downDeltaB;
                    break;
                case "seedsize":
                    diff = (sA?.seedsize ?? 0) - (sB?.seedsize ?? 0);
                    break;
                case "seeding":
                    diff = (sA?.seeding ?? 0) - (sB?.seeding ?? 0);
                    break;
                case "bonus_points":
                    diff = (sA?.bonus_points ?? 0) - (sB?.bonus_points ?? 0);
                    break;
                case "tokens":
                    diff = (sA?.tokens ?? 0) - (sB?.tokens ?? 0);
                    break;
                case "last_sync": {
                    const timeA = new Date(a.tracker.last_sync).getTime() || 0;
                    const timeB = new Date(b.tracker.last_sync).getTime() || 0;
                    diff = timeA - timeB;
                    break;
                }
            }

            return sortDirection === "desc" ? -diff : diff;
        });

        return list;
    }, [activeTrackers, searchQuery, sortField, sortDirection, isTimeScoped, settings.combineBonusAndBuffer]);

    // Head to head calculation with dynamic fallback for initial async loading
    const resolvedTrackerAId = trackerAId && activeTrackers.some((t) => t.tracker.id === trackerAId)
        ? trackerAId
        : (activeTrackers[0]?.tracker.id ?? 0);

    const resolvedTrackerBId = trackerBId && activeTrackers.some((t) => t.tracker.id === trackerBId && t.tracker.id !== resolvedTrackerAId)
        ? trackerBId
        : (activeTrackers.find((t) => t.tracker.id !== resolvedTrackerAId)?.tracker.id ?? activeTrackers[1]?.tracker.id ?? 0);

    const trackerA = activeTrackers.find((t) => t.tracker.id === resolvedTrackerAId);
    const trackerB = activeTrackers.find((t) => t.tracker.id === resolvedTrackerBId);

    const duelResults = useMemo(() => {
        if (!trackerA || !trackerB) return null;
        return calculateHeadToHead(trackerA, trackerB, settings.unitSystem);
    }, [trackerA, trackerB, settings.unitSystem]);

    const duelScore = useMemo(() => {
        if (!duelResults) return { winsA: 0, winsB: 0, ties: 0 };
        let winsA = 0;
        let winsB = 0;
        let ties = 0;
        duelResults.forEach((r) => {
            if (r.winner === "A") winsA++;
            else if (r.winner === "B") winsB++;
            else if (r.winner === "tie") ties++;
        });
        return { winsA, winsB, ties };
    }, [duelResults]);

    return (
        <div className="space-y-8">
            {/* 1. Fleet Leaderboard Table Section */}
            <div className="space-y-4">
                {/* Controls Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* View Presets */}
                    <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                        {(["overview", "bandwidth", "storage", "health"] as TableViewPreset[]).map((p) => (
                            <button
                                key={p}
                                type="button"
                                onClick={() => setViewPreset(p)}
                                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-all cursor-pointer ${
                                    viewPreset === p
                                        ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                }`}
                            >
                                {p} View
                            </button>
                        ))}
                    </div>

                    {/* Search Input */}
                    <div className="relative w-full sm:w-64">
                        <input
                            type="text"
                            placeholder="Filter by name or abbreviation..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5 pl-8 text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                        <svg
                            className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-2.5 top-2"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="2"
                            stroke="currentColor"
                        >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                        </svg>
                    </div>
                </div>

                {/* Table Card */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider text-[10px]">
                                    <th
                                        className="py-3 px-4 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200"
                                        onClick={() => handleSort("name")}
                                    >
                                        Tracker {sortField === "name" && (sortDirection === "desc" ? "↓" : "↑")}
                                    </th>

                                    {(viewPreset === "overview" || viewPreset === "bandwidth") && (
                                         <>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("buffer")}
                                            >
                                                Buffer {isTimeScoped ? `(${rangeLabel} Δ)` : ""} {sortField === "buffer" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("ratio")}
                                            >
                                                Ratio {isTimeScoped ? `(${rangeLabel})` : ""} {sortField === "ratio" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("upload")}
                                            >
                                                Upload {isTimeScoped ? `(${rangeLabel} Δ)` : ""} {sortField === "upload" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("download")}
                                            >
                                                Download {isTimeScoped ? `(${rangeLabel} Δ)` : ""} {sortField === "download" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                        </>
                                    )}

                                    {viewPreset === "bandwidth" && !isTimeScoped && (
                                        <>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("uploadDelta")}
                                            >
                                                Upload Delta {sortField === "uploadDelta" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("downloadDelta")}
                                            >
                                                Download Delta {sortField === "downloadDelta" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                        </>
                                    )}

                                    {viewPreset === "overview" && (
                                        <th
                                            className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                            onClick={() => handleSort("effectiveBuffer")}
                                        >
                                            Effective Buffer {sortField === "effectiveBuffer" && (sortDirection === "desc" ? "↓" : "↑")}
                                        </th>
                                    )}

                                    {viewPreset === "storage" && (
                                        <>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("seedsize")}
                                            >
                                                Seed Size {sortField === "seedsize" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("seeding")}
                                            >
                                                Torrents {sortField === "seeding" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                        </>
                                    )}

                                    {(viewPreset === "overview" || viewPreset === "health") && (
                                        <>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("bonus_points")}
                                            >
                                                Bonus Points {sortField === "bonus_points" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                            <th
                                                className="py-3 px-3 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                                onClick={() => handleSort("tokens")}
                                            >
                                                Tokens {sortField === "tokens" && (sortDirection === "desc" ? "↓" : "↑")}
                                            </th>
                                        </>
                                    )}

                                    {(viewPreset === "overview" || viewPreset === "health" || viewPreset === "bandwidth") && (
                                        <th
                                            className="py-3 px-4 cursor-pointer hover:text-slate-900 dark:hover:text-slate-200 text-right"
                                            onClick={() => handleSort("last_sync")}
                                        >
                                            Last Sync {sortField === "last_sync" && (sortDirection === "desc" ? "↓" : "↑")}
                                        </th>
                                    )}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                                {filteredAndSorted.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-8 text-center text-slate-400 dark:text-slate-500">
                                            No active trackers matched your filter.
                                        </td>
                                    </tr>
                                ) : (
                                    filteredAndSorted.map(({ tracker, stats }) => {
                                        const up = stats?.current.upload ?? 0;
                                        const down = stats?.current.download ?? 0;
                                        const buffer = up - down;
                                        const ratio = formatRatio(up, down);

                                        const upDeltaVal = stats?.delta.upload ?? 0;
                                        const downDeltaVal = stats?.delta.download ?? 0;
                                        const bufferDeltaVal = upDeltaVal - downDeltaVal;
                                        const periodRatio =
                                            upDeltaVal === 0 && downDeltaVal === 0
                                                ? { ratio: 0, text: "—" }
                                                : formatRatio(upDeltaVal, downDeltaVal);

                                        const upDeltaFormatted = formatDeltaBytes(stats?.delta.upload, settings.unitSystem);
                                        const downDeltaFormatted = formatDeltaBytes(stats?.delta.download, settings.unitSystem);
                                        const bufferDeltaFormatted = formatDeltaBytes(bufferDeltaVal, settings.unitSystem);

                                        const uploadConversion = tracker.definition?.bonus_conversion?.upload;
                                        const bonusReserve = calculateReserveBuffer(stats?.current.bonus_points ?? null, uploadConversion);
                                        const effBuffer = calculateEffectiveBuffer(
                                            buffer,
                                            stats?.current.bonus_points ?? null,
                                            uploadConversion,
                                            { upload: up, download: down }
                                        ) ?? (buffer + bonusReserve);

                                        return (
                                            <tr
                                                key={tracker.id}
                                                className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors"
                                            >
                                                {/* Tracker Column */}
                                                <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                                                    <div className="flex items-center gap-2.5">
                                                        <TrackerAvatar
                                                            slug={tracker.slug} label={tracker.definition?.abbr}
                                                            name={tracker.name}
                                                            size="sm"
                                                            className="rounded-lg shadow-2xs"
                                                        />
                                                        <div>
                                                            <div className="font-bold text-slate-900 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                                                                {tracker.name}
                                                            </div>
                                                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                                                                {trackerLabel(tracker)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>

                                                {/* Overview & Bandwidth Columns */}
                                                {(viewPreset === "overview" || viewPreset === "bandwidth") && (
                                                    <>
                                                        <td className="py-3.5 px-3 text-right">
                                                            {isTimeScoped ? (
                                                                <>
                                                                    <div
                                                                        className={`font-black ${
                                                                            bufferDeltaFormatted.isPositive
                                                                                ? "text-emerald-700 dark:text-emerald-400"
                                                                                : bufferDeltaFormatted.isNegative
                                                                                ? "text-rose-600 dark:text-rose-400"
                                                                                : "text-slate-800 dark:text-slate-200"
                                                                        }`}
                                                                    >
                                                                        {bufferDeltaFormatted.text}
                                                                    </div>
                                                                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                        {formatBuffer(buffer, settings.unitSystem)} all-time
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <span
                                                                    className={`font-black ${
                                                                        buffer >= 0 ? "text-slate-800 dark:text-slate-200" : "text-rose-600 dark:text-rose-400"
                                                                    }`}
                                                                >
                                                                    {formatBuffer(buffer, settings.unitSystem)}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right">
                                                            {isTimeScoped ? (
                                                                <>
                                                                    <div className="font-bold text-slate-800 dark:text-slate-200">
                                                                        {periodRatio.text}
                                                                    </div>
                                                                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                        {ratio.text} all-time
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                                                    {ratio.text}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right">
                                                            {isTimeScoped ? (
                                                                <>
                                                                    <div
                                                                        className={`font-black ${
                                                                            upDeltaFormatted.isPositive
                                                                                ? "text-emerald-700 dark:text-emerald-400"
                                                                                : "text-slate-800 dark:text-slate-200"
                                                                        }`}
                                                                    >
                                                                        {upDeltaFormatted.text}
                                                                    </div>
                                                                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                        {stats?.current.upload != null
                                                                            ? bytesToString(stats.current.upload, settings.unitSystem)
                                                                            : "—"}{" "}
                                                                        all-time
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                                                    {stats?.current.upload != null
                                                                        ? bytesToString(stats.current.upload, settings.unitSystem)
                                                                        : "—"}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right">
                                                            {isTimeScoped ? (
                                                                <>
                                                                    <div
                                                                        className={`font-black ${
                                                                            downDeltaFormatted.isPositive
                                                                                ? "text-indigo-700 dark:text-indigo-400"
                                                                                : "text-slate-800 dark:text-slate-200"
                                                                        }`}
                                                                    >
                                                                        {downDeltaFormatted.text}
                                                                    </div>
                                                                    <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                        {stats?.current.download != null
                                                                            ? bytesToString(stats.current.download, settings.unitSystem)
                                                                            : "—"}{" "}
                                                                        all-time
                                                                    </div>
                                                                </>
                                                            ) : (
                                                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                                                    {stats?.current.download != null
                                                                        ? bytesToString(stats.current.download, settings.unitSystem)
                                                                        : "—"}
                                                                </span>
                                                            )}
                                                        </td>
                                                    </>
                                                )}

                                                {viewPreset === "bandwidth" && !isTimeScoped && (
                                                    <>
                                                        <td className="py-3.5 px-3 text-right font-medium">
                                                            {stats?.delta.upload != null ? (
                                                                <span
                                                                    className={
                                                                        stats.delta.upload > 0
                                                                            ? "text-emerald-700 dark:text-emerald-400 font-bold"
                                                                            : "text-slate-600 dark:text-slate-400"
                                                                    }
                                                                >
                                                                    {formatDeltaBytes(stats.delta.upload, settings.unitSystem).text}
                                                                </span>
                                                            ) : (
                                                                "—"
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right font-medium text-slate-600 dark:text-slate-400">
                                                            {stats?.delta.download != null
                                                                ? formatDeltaBytes(stats.delta.download, settings.unitSystem).text
                                                                : "—"}
                                                        </td>
                                                    </>
                                                )}

                                                {/* Overview: Effective Buffer Column */}
                                                {viewPreset === "overview" && (
                                                    <td className="py-3.5 px-3 text-right">
                                                        <div className="font-black text-slate-800 dark:text-slate-200">
                                                            {formatBuffer(effBuffer, settings.unitSystem)}
                                                        </div>
                                                        {bonusReserve > 0 && (
                                                            <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold truncate">
                                                                +{bytesToString(bonusReserve, settings.unitSystem)} bonus buffer
                                                            </div>
                                                        )}
                                                    </td>
                                                )}

                                                {/* Storage Columns */}
                                                {viewPreset === "storage" && (
                                                    <>
                                                        <td className="py-3.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300">
                                                            <div>
                                                                {stats?.current.seedsize != null
                                                                    ? bytesToString(stats.current.seedsize, settings.unitSystem)
                                                                    : "—"}
                                                            </div>
                                                            {isTimeScoped && stats?.delta.seedsize != null && stats.delta.seedsize !== 0 && (
                                                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                    {formatDeltaBytes(stats.delta.seedsize, settings.unitSystem).text}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right font-medium text-slate-700 dark:text-slate-300">
                                                            <div>
                                                                {stats?.current.seeding != null
                                                                    ? stats.current.seeding.toLocaleString()
                                                                    : "—"}
                                                            </div>
                                                            {isTimeScoped && stats?.delta.seeding != null && stats.delta.seeding !== 0 && (
                                                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium truncate">
                                                                    {formatDeltaNumber(stats.delta.seeding).text}
                                                                </div>
                                                            )}
                                                        </td>
                                                    </>
                                                )}

                                                {/* Health & Economy Columns */}
                                                {(viewPreset === "overview" || viewPreset === "health") && (
                                                    <>
                                                        <td className="py-3.5 px-3 text-right font-medium text-amber-700 dark:text-amber-400">
                                                            <div>
                                                                {stats?.current.bonus_points != null
                                                                    ? Math.round(stats.current.bonus_points).toLocaleString()
                                                                    : "—"}
                                                            </div>
                                                            {isTimeScoped && stats?.delta.bonus_points != null && stats.delta.bonus_points !== 0 && (
                                                                <div className="text-[10px] text-amber-600/70 dark:text-amber-400/70 font-medium truncate">
                                                                    {formatDeltaNumber(stats.delta.bonus_points).text}
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="py-3.5 px-3 text-right font-medium text-indigo-700 dark:text-indigo-400">
                                                            {stats?.current.tokens != null
                                                                ? stats.current.tokens.toLocaleString()
                                                                : "—"}
                                                        </td>
                                                    </>
                                                )}

                                                {(viewPreset === "overview" || viewPreset === "health" || viewPreset === "bandwidth") && (
                                                    <td className="py-3.5 px-4 text-right text-[11px] text-slate-400 dark:text-slate-500">
                                                        {formatRelativeTime(tracker.last_sync)}
                                                    </td>
                                                )}
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            {/* 2. Head-to-Head Tracker Duel Tool */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-4">
                    <div>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            1v1 Duel Sandbox
                        </span>
                        <h3 className="text-base font-black text-slate-900 dark:text-slate-100 tracking-tight mt-0.5">
                            Head-to-Head Tracker Comparison
                        </h3>
                    </div>

                    {/* Duel Score Badge */}
                    {trackerA && trackerB && duelResults && (
                        <div className="inline-flex items-center gap-2 px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
                            <span className="text-blue-600 dark:text-blue-400">{trackerLabel(trackerA.tracker)} ({duelScore.winsA})</span>
                            <span className="text-slate-400 dark:text-slate-500">vs</span>
                            <span className="text-purple-600 dark:text-purple-400">{trackerLabel(trackerB.tracker)} ({duelScore.winsB})</span>
                            {duelScore.ties > 0 && <span className="text-slate-400 dark:text-slate-500">({duelScore.ties} ties)</span>}
                        </div>
                    )}
                </div>

                {/* Tracker Selectors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 space-y-2">
                        <label className="text-xs font-bold text-blue-900 dark:text-blue-300 block">
                            Tracker A:
                        </label>
                        <TrackerSelect
                            value={resolvedTrackerAId}
                            onChange={(v) => setTrackerAId(Number(v))}
                            items={activeTrackers.map(({ tracker }) => ({
                                value: tracker.id,
                                name: tracker.name,
                                abbr: trackerLabel(tracker),
                                disabled: tracker.id === resolvedTrackerBId,
                            }))}
                            className="w-full"
                        />
                    </div>

                    <div className="p-3.5 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/40 space-y-2">
                        <label className="text-xs font-bold text-purple-900 dark:text-purple-300 block">
                            Tracker B:
                        </label>
                        <TrackerSelect
                            value={resolvedTrackerBId}
                            onChange={(v) => setTrackerBId(Number(v))}
                            items={activeTrackers.map(({ tracker }) => ({
                                value: tracker.id,
                                name: tracker.name,
                                abbr: trackerLabel(tracker),
                                disabled: tracker.id === resolvedTrackerAId,
                            }))}
                            className="w-full"
                        />
                    </div>
                </div>

                {/* Comparison Rows */}
                {duelResults && (
                    <div className="space-y-2">
                        {duelResults.map((m) => (
                            <div
                                key={m.key}
                                className="grid grid-cols-12 items-center p-3 rounded-xl border border-slate-100 dark:border-slate-800/80 hover:border-slate-200 dark:hover:border-slate-700 bg-slate-50/30 dark:bg-slate-800/20 transition-all text-xs"
                            >
                                {/* Left value: Tracker A */}
                                <div className="col-span-4 flex items-center gap-2">
                                    {m.winner === "A" && (
                                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                                            Win
                                        </span>
                                    )}
                                    <span
                                        className={`font-bold truncate ${
                                            m.winner === "A" ? "text-slate-900 dark:text-slate-100 font-black" : "text-slate-600 dark:text-slate-400"
                                        }`}
                                    >
                                        {m.textA}
                                    </span>
                                </div>

                                {/* Center: Metric Label */}
                                <div className="col-span-4 text-center font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[10px]">
                                    {m.label}
                                </div>

                                {/* Right value: Tracker B */}
                                <div className="col-span-4 flex items-center justify-end gap-2 text-right">
                                    <span
                                        className={`font-bold truncate ${
                                            m.winner === "B" ? "text-slate-900 dark:text-slate-100 font-black" : "text-slate-600 dark:text-slate-400"
                                        }`}
                                    >
                                        {m.textB}
                                    </span>
                                    {m.winner === "B" && (
                                        <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50">
                                            Win
                                        </span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
