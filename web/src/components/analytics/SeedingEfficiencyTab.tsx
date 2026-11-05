import { useMemo } from "react";
import type { TrackerWithStats, QueryRange } from "../../types/tracker";
import type { EfficiencyCategory } from "../../types/analytics";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { calculateEfficiencyMetrics } from "../../api/analytics";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { trackerLabel } from "../../utils/trackers";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";

interface SeedingEfficiencyTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
}

type SortColumn = "rank" | "name" | "seedsize" | "traffic_yield" | "bonus_yield" | "total_yield" | "grade";
type SortDirection = "asc" | "desc";

const CATEGORY_PARAM = oneOfParam<EfficiencyCategory | "all">([
    "all", "star_performer", "bonus_harvester", "swarm_mover", "cold_archive", "high_yield", "steady", "untracked",
]);
const SORT_PARAM = oneOfParam<SortColumn>(["rank", "name", "seedsize", "traffic_yield", "bonus_yield", "total_yield", "grade"]);
const DIR_PARAM = oneOfParam<SortDirection>(["asc", "desc"]);
const SORT_KEY = storageKey("analytics", "efficiency_sort");
const DIR_KEY = storageKey("analytics", "efficiency_dir");

export function SeedingEfficiencyTab({
    trackersWithStats,
    range = "1w",
}: SeedingEfficiencyTabProps) {
    const { settings } = useSettings();
    // Kept in the URL; the sort is also remembered between visits.
    const [selectedCategory, setSelectedCategory] = useUrlState("category", CATEGORY_PARAM, "all");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [sortColumn, setSortColumn] = useUrlState("sort", SORT_PARAM, "rank", { remember: SORT_KEY });
    const [sortDirection, setSortDirection] = useUrlState("dir", DIR_PARAM, "asc", { remember: DIR_KEY });

    const durationDays = useMemo(() => {
        if (range === "1d" || range === "24h") return 1;
        if (range === "1M" || range === "30d" || range === "1m") return 30;
        if (range === "all") return 90;
        return 7;
    }, [range]);

    const timeWindowLabel = useMemo(() => {
        if (durationDays === 1) return "day";
        if (durationDays === 7) return "week";
        if (durationDays === 30) return "month";
        return `${durationDays}d`;
    }, [durationDays]);

    const tbUnitLabel = settings.unitSystem === "decimal" ? "TB" : "TiB";
    const tbFullUnitLabel = settings.unitSystem === "decimal" ? "Terabyte" : "Tebibyte";

    const metrics = useMemo(() => {
        return calculateEfficiencyMetrics(trackersWithStats, durationDays);
    }, [trackersWithStats, durationDays]);

    const reportingTrackers = useMemo(() => {
        return metrics.filter((m) => m.category !== "untracked");
    }, [metrics]);

    const untrackedTrackers = useMemo(() => {
        return metrics.filter((m) => m.category === "untracked");
    }, [metrics]);

    // Group trackers by quadrant category
    const starPerformers = useMemo(() => reportingTrackers.filter((m) => m.category === "star_performer"), [reportingTrackers]);
    const bonusHarvesters = useMemo(() => reportingTrackers.filter((m) => m.category === "bonus_harvester"), [reportingTrackers]);
    const swarmMovers = useMemo(() => reportingTrackers.filter((m) => m.category === "swarm_mover"), [reportingTrackers]);
    const coldArchives = useMemo(() => reportingTrackers.filter((m) => m.category === "cold_archive"), [reportingTrackers]);

    // Top Advisor Insights
    const topBufferProducer = useMemo(() => {
        if (reportingTrackers.length === 0) return null;
        return [...reportingTrackers].sort((a, b) => {
            const aVal = settings.combineBonusAndBuffer
                ? (a.totalPeriodPerTB ?? a.trafficPeriodPerTB ?? 0)
                : (a.trafficPeriodPerTB ?? 0);
            const bVal = settings.combineBonusAndBuffer
                ? (b.totalPeriodPerTB ?? b.trafficPeriodPerTB ?? 0)
                : (b.trafficPeriodPerTB ?? 0);
            return bVal - aVal;
        })[0];
    }, [reportingTrackers, settings.combineBonusAndBuffer]);

    const topBonusHarvester = useMemo(() => {
        if (reportingTrackers.length === 0) return null;
        return [...reportingTrackers].sort((a, b) => {
            const aVal = a.bonusPeriodPerTB ?? 0;
            const bVal = b.bonusPeriodPerTB ?? 0;
            if (bVal !== aVal) return bVal - aVal;
            return (b.bpYieldPerGBDay ?? 0) - (a.bpYieldPerGBDay ?? 0);
        })[0];
    }, [reportingTrackers]);

    const coldStorageFootprint = useMemo(() => {
        return coldArchives.reduce((sum, m) => sum + (m.seedsize ?? 0), 0);
    }, [coldArchives]);

    // Filtered and Sorted Table Data
    const tableData = useMemo(() => {
        let list = [...reportingTrackers];

        if (selectedCategory !== "all") {
            list = list.filter((m) => m.category === selectedCategory);
        }

        if (searchQuery.trim()) {
            const query = searchQuery.toLowerCase();
            list = list.filter(
                (m) =>
                    m.tracker.name.toLowerCase().includes(query) ||
                    trackerLabel(m.tracker).toLowerCase().includes(query)
            );
        }

        list.sort((a, b) => {
            let res = 0;
            const aPrimary = settings.combineBonusAndBuffer
                ? (a.totalPeriodPerTB ?? a.trafficPeriodPerTB ?? 0)
                : (a.trafficPeriodPerTB ?? 0);
            const bPrimary = settings.combineBonusAndBuffer
                ? (b.totalPeriodPerTB ?? b.trafficPeriodPerTB ?? 0)
                : (b.trafficPeriodPerTB ?? 0);

            switch (sortColumn) {
                case "rank":
                    // Default ranking by primary return per TB descending
                    res = bPrimary - aPrimary;
                    break;
                case "name":
                    res = a.tracker.name.localeCompare(b.tracker.name);
                    break;
                case "seedsize":
                    res = (b.seedsize ?? 0) - (a.seedsize ?? 0);
                    break;
                case "traffic_yield":
                    res = (b.trafficPeriodPerTB ?? 0) - (a.trafficPeriodPerTB ?? 0);
                    break;
                case "bonus_yield": {
                    const aVal = a.bonusPeriodPerTB ?? 0;
                    const bVal = b.bonusPeriodPerTB ?? 0;
                    if (bVal !== aVal) {
                        res = bVal - aVal;
                    } else {
                        res = (b.bpYieldPerGBDay ?? 0) - (a.bpYieldPerGBDay ?? 0);
                    }
                    break;
                }
                case "total_yield":
                    res = bPrimary - aPrimary;
                    break;
                case "grade": {
                    const gradeOrder: Record<string, number> = { "A+": 5, A: 4, B: 3, C: 2, F: 1 };
                    const aGrade = a.efficiencyGrade ? gradeOrder[a.efficiencyGrade] ?? 0 : 0;
                    const bGrade = b.efficiencyGrade ? gradeOrder[b.efficiencyGrade] ?? 0 : 0;
                    res = bGrade - aGrade;
                    break;
                }
            }

            return sortDirection === "asc" ? res : -res;
        });

        return list;
    }, [reportingTrackers, selectedCategory, searchQuery, sortColumn, sortDirection, settings.combineBonusAndBuffer]);

    const handleSort = (col: SortColumn) => {
        if (sortColumn === col) {
            setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
        } else {
            setSortColumn(col);
            setSortDirection("asc");
        }
    };

    const getSortIndicator = (col: SortColumn) => {
        if (sortColumn !== col) {
            return <span className="text-slate-300 dark:text-slate-600 ml-1">↕</span>;
        }
        return (
            <span className="text-blue-600 dark:text-blue-400 font-bold ml-1">
                {sortDirection === "asc" ? "↑" : "↓"}
            </span>
        );
    };

    return (
        <div className="space-y-6">
            {/* Header Info Banner */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                    </svg>
                    <span>Storage-to-Bandwidth ROI Analysis</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                    "Bang for your Byte": Dual-Engine Seeding Efficiency
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
                    Evaluates how effectively your allocated disk space produces upload traffic and bonus points over the selected time window ({durationDays} days).
                    Trackers earn through two distinct engines: network transfer traffic (swarm demand) and bonus point velocity.
                </p>
            </div>

            {/* Advisor Insights Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* 1. Top Buffer Producer */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4.5 shadow-xs flex flex-col justify-between space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            Top Buffer Producer
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
                            Leader
                        </span>
                    </div>
                    {topBufferProducer ? (
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <TrackerAvatar
                                    slug={topBufferProducer.tracker.slug} label={topBufferProducer.tracker.definition?.abbr}
                                    name={topBufferProducer.tracker.name}
                                    size="sm"
                                    className="rounded-md"
                                />
                                <div>
                                    <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                        {topBufferProducer.tracker.name}
                                    </div>
                                    <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">
                                        {((topBufferProducer.uploadDelta ?? 0) + (settings.combineBonusAndBuffer ? (topBufferProducer.bpBufferDelta ?? 0) : 0)) > 0 ? (
                                            <span>
                                                +{bytesToString((topBufferProducer.uploadDelta ?? 0) + (settings.combineBonusAndBuffer ? (topBufferProducer.bpBufferDelta ?? 0) : 0), settings.unitSystem)} gained
                                            </span>
                                        ) : topBufferProducer.uploadDelta != null ? (
                                            <span>+{bytesToString(topBufferProducer.uploadDelta, settings.unitSystem)} upload</span>
                                        ) : (
                                            "—"
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                                {topBufferProducer.totalPeriodPerTB != null && topBufferProducer.totalPeriodPerTB > 0 ? (
                                    <span>
                                        Yielding ~
                                        <strong className="text-slate-700 dark:text-slate-300 font-bold">
                                            +{bytesToString(Math.round(topBufferProducer.totalPeriodPerTB), settings.unitSystem)}
                                        </strong>{" "}
                                        / {tbFullUnitLabel} seeded / {timeWindowLabel}
                                    </span>
                                ) : (
                                    <span>Highest absolute output this period</span>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="text-xs text-slate-400">No data available</div>
                    )}
                </div>

                {/* 2. Top Bonus Harvester */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4.5 shadow-xs flex flex-col justify-between space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            Top Bonus Harvester
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60">
                            Farming
                        </span>
                    </div>
                    {topBonusHarvester && ((topBonusHarvester.bpBufferDelta != null && topBonusHarvester.bpBufferDelta > 0) || (topBonusHarvester.bpDelta != null && topBonusHarvester.bpDelta > 0)) ? (
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <TrackerAvatar
                                    slug={topBonusHarvester.tracker.slug} label={topBonusHarvester.tracker.definition?.abbr}
                                    name={topBonusHarvester.tracker.name}
                                    size="sm"
                                    className="rounded-md"
                                />
                                <div>
                                    <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                        {topBonusHarvester.tracker.name}
                                    </div>
                                    <div className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                                        {topBonusHarvester.bpBufferDelta != null && topBonusHarvester.bpBufferDelta > 0 ? (
                                            <span>
                                                +{bytesToString(topBonusHarvester.bpBufferDelta, settings.unitSystem)} bonus buffer
                                            </span>
                                        ) : topBonusHarvester.bpDelta != null ? (
                                            <span>
                                                +{Math.round(topBonusHarvester.bpDelta).toLocaleString()} BP earned
                                            </span>
                                        ) : (
                                            "—"
                                        )}
                                    </div>
                                </div>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                                {topBonusHarvester.bonusPeriodPerTB != null && topBonusHarvester.bonusPeriodPerTB > 0 ? (
                                    <span>
                                        Yielding ~
                                        <strong className="text-slate-700 dark:text-slate-300 font-bold">
                                            +{bytesToString(Math.round(topBonusHarvester.bonusPeriodPerTB), settings.unitSystem)}
                                        </strong>{" "}
                                        / {tbFullUnitLabel} seeded / {timeWindowLabel}
                                    </span>
                                ) : topBonusHarvester.bpYieldPerGBDay != null ? (
                                    <span>
                                        Yielding ~
                                        <strong className="text-slate-700 dark:text-slate-300 font-bold">
                                            +{(topBonusHarvester.bpYieldPerGBDay * durationDays).toFixed(1)} BP/GB
                                        </strong>{" "}
                                        seeded / {timeWindowLabel}
                                    </span>
                                ) : (
                                    <span>Earning highest points per gigabyte seeded</span>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="text-xs text-slate-400">No bonus points data available</div>
                    )}
                </div>

                {/* 3. Cold Storage Footprint */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4.5 shadow-xs flex flex-col justify-between space-y-2.5">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            Cold Storage Footprint
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                            {coldArchives.length} Trackers
                        </span>
                    </div>
                    <div>
                        <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                            {bytesToString(coldStorageFootprint, settings.unitSystem)}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-tight">
                            {coldArchives.length > 0
                                ? "Torrents with low traffic and bonus yield; prime candidates for storage pruning or re-allocation."
                                : "No cold archive storage detected; all trackers are actively generating yields."}
                        </p>
                    </div>
                </div>
            </div>

            {/* Dual-Engine Quadrants Matrix */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                    <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            Dual-Engine Efficiency Matrix
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Categorizes swarms by Traffic Engine (network upload activity) vs Bonus Engine (point generation velocity).
                        </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                        {reportingTrackers.length} active storage profiles
                    </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* Q1: Star Performers */}
                    <button
                        type="button"
                        onClick={() => setSelectedCategory(selectedCategory === "star_performer" ? "all" : "star_performer")}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                            selectedCategory === "star_performer"
                                ? "bg-emerald-500/10 border-emerald-500 ring-2 ring-emerald-500/30"
                                : "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/50 hover:border-emerald-400"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                                <span className="font-bold text-sm text-emerald-900 dark:text-emerald-300">
                                    Star Performers
                                </span>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200">
                                {starPerformers.length}
                            </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                            Both engines firing: active swarm upload traffic paired with high bonus point generation.
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {starPerformers.length > 0 ? (
                                starPerformers.map((m) => (
                                    <span
                                        key={m.tracker.id}
                                        className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800/80 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs"
                                    >
                                        <TrackerAvatar slug={m.tracker.slug} label={m.tracker.definition?.abbr} name={m.tracker.name} size="xs" />
                                        <span>{m.tracker.name}</span>
                                        <span className="font-mono text-[10px] text-slate-400">
                                            ({bytesToString(m.seedsize ?? 0, settings.unitSystem)})
                                        </span>
                                    </span>
                                ))
                            ) : (
                                <span className="text-xs text-slate-400 italic">No trackers in this quadrant</span>
                            )}
                        </div>
                    </button>

                    {/* Q2: Bonus Harvesters */}
                    <button
                        type="button"
                        onClick={() => setSelectedCategory(selectedCategory === "bonus_harvester" ? "all" : "bonus_harvester")}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                            selectedCategory === "bonus_harvester"
                                ? "bg-amber-500/10 border-amber-500 ring-2 ring-amber-500/30"
                                : "bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-800/50 hover:border-amber-400"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                                <span className="font-bold text-sm text-amber-900 dark:text-amber-300">
                                    Bonus Harvesters
                                </span>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                                {bonusHarvesters.length}
                            </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                            Passive yield kings: lower upload bandwidth, but vital point velocity converts into significant buffer.
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {bonusHarvesters.length > 0 ? (
                                bonusHarvesters.map((m) => (
                                    <span
                                        key={m.tracker.id}
                                        className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800/80 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs"
                                    >
                                        <TrackerAvatar slug={m.tracker.slug} label={m.tracker.definition?.abbr} name={m.tracker.name} size="xs" />
                                        <span>{m.tracker.name}</span>
                                        <span className="font-mono text-[10px] text-slate-400">
                                            ({bytesToString(m.seedsize ?? 0, settings.unitSystem)})
                                        </span>
                                    </span>
                                ))
                            ) : (
                                <span className="text-xs text-slate-400 italic">No trackers in this quadrant</span>
                            )}
                        </div>
                    </button>

                    {/* Q3: Swarm Movers */}
                    <button
                        type="button"
                        onClick={() => setSelectedCategory(selectedCategory === "swarm_mover" ? "all" : "swarm_mover")}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                            selectedCategory === "swarm_mover"
                                ? "bg-sky-500/10 border-sky-500 ring-2 ring-sky-500/30"
                                : "bg-sky-50/40 dark:bg-sky-950/20 border-sky-200/80 dark:border-sky-800/50 hover:border-sky-400"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                                <span className="font-bold text-sm text-sky-900 dark:text-sky-300">
                                    Swarm Movers
                                </span>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200">
                                {swarmMovers.length}
                            </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                            Traffic engines: high upload volume generated from active seeders and leechers, with minimal BP reliance.
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {swarmMovers.length > 0 ? (
                                swarmMovers.map((m) => (
                                    <span
                                        key={m.tracker.id}
                                        className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800/80 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs"
                                    >
                                        <TrackerAvatar slug={m.tracker.slug} label={m.tracker.definition?.abbr} name={m.tracker.name} size="xs" />
                                        <span>{m.tracker.name}</span>
                                        <span className="font-mono text-[10px] text-slate-400">
                                            ({bytesToString(m.seedsize ?? 0, settings.unitSystem)})
                                        </span>
                                    </span>
                                ))
                            ) : (
                                <span className="text-xs text-slate-400 italic">No trackers in this quadrant</span>
                            )}
                        </div>
                    </button>

                    {/* Q4: Cold Archives */}
                    <button
                        type="button"
                        onClick={() => setSelectedCategory(selectedCategory === "cold_archive" ? "all" : "cold_archive")}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer space-y-3 ${
                            selectedCategory === "cold_archive"
                                ? "bg-slate-500/10 border-slate-500 ring-2 ring-slate-500/30"
                                : "bg-slate-50 dark:bg-slate-800/40 border-slate-200/80 dark:border-slate-800 hover:border-slate-400"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" />
                                <span className="font-bold text-sm text-slate-800 dark:text-slate-200">
                                    Cold Archives
                                </span>
                            </div>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200">
                                {coldArchives.length}
                            </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-snug">
                            Idle swarms: low network transfer and minimal bonus points. Consider pruning or re-allocating storage.
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                            {coldArchives.length > 0 ? (
                                coldArchives.map((m) => (
                                    <span
                                        key={m.tracker.id}
                                        className="inline-flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs"
                                    >
                                        <TrackerAvatar slug={m.tracker.slug} label={m.tracker.definition?.abbr} name={m.tracker.name} size="xs" />
                                        <span>{m.tracker.name}</span>
                                        <span className="font-mono text-[10px] text-slate-400">
                                            ({bytesToString(m.seedsize ?? 0, settings.unitSystem)})
                                        </span>
                                    </span>
                                ))
                            ) : (
                                <span className="text-xs text-slate-400 italic">No trackers in this quadrant</span>
                            )}
                        </div>
                    </button>
                </div>
            </div>

            {/* Interactive Ranked Table */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                {/* Table Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80 pb-3">
                    {/* Category Filter Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[
                            { id: "all", label: `All (${reportingTrackers.length})` },
                            { id: "star_performer", label: `Stars (${starPerformers.length})` },
                            { id: "bonus_harvester", label: `Harvesters (${bonusHarvesters.length})` },
                            { id: "swarm_mover", label: `Movers (${swarmMovers.length})` },
                            { id: "cold_archive", label: `Cold (${coldArchives.length})` },
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSelectedCategory(tab.id as EfficiencyCategory | "all")}
                                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                                    selectedCategory === tab.id
                                        ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Search Box */}
                    <div className="w-full sm:w-56">
                        <input
                            type="text"
                            placeholder="Filter by tracker..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-500"
                        />
                    </div>
                </div>

                {/* Table Context Caption */}
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Showing buffer generated and yield rates per 1 {tbUnitLabel} seeded over {durationDays === 1 ? "the past 24 hours" : `the past ${durationDays} days`}.
                </div>

                {/* Table Container */}
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                                <th
                                    scope="col"
                                    onClick={() => handleSort("rank")}
                                    className="py-3 px-3 cursor-pointer select-none w-12 font-bold"
                                >
                                    # {getSortIndicator("rank")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("name")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold"
                                >
                                    Tracker {getSortIndicator("name")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("seedsize")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold text-right"
                                    title="Allocated disk footprint for seeded torrents"
                                >
                                    Footprint {getSortIndicator("seedsize")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("traffic_yield")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold text-right"
                                    title="Actual upload traffic transferred (with rate per TB seeded in subtext)"
                                >
                                    Upload {getSortIndicator("traffic_yield")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("bonus_yield")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold text-right"
                                    title="Actual buffer earned from bonus points (with rate per TB seeded in subtext)"
                                >
                                    Bonus Buffer {getSortIndicator("bonus_yield")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("total_yield")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold text-right"
                                    title="Actual combined buffer gained from upload and bonus points"
                                >
                                    {settings.combineBonusAndBuffer ? "Total Buffer" : "Upload"}{" "}
                                    {getSortIndicator("total_yield")}
                                </th>
                                <th
                                    scope="col"
                                    onClick={() => handleSort("grade")}
                                    className="py-3 px-3 cursor-pointer select-none font-bold text-center w-20"
                                    title="Standardized efficiency grade based on daily return per TB"
                                >
                                    Grade {getSortIndicator("grade")}
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {tableData.length > 0 ? (
                                tableData.map((m, idx) => {
                                    const primaryPeriodPerTB = settings.combineBonusAndBuffer
                                        ? (m.totalPeriodPerTB ?? m.trafficPeriodPerTB ?? 0)
                                        : (m.trafficPeriodPerTB ?? 0);
                                    const totalGenerated = settings.combineBonusAndBuffer
                                        ? (m.uploadDelta ?? 0) + (m.bpBufferDelta ?? 0)
                                        : (m.uploadDelta ?? 0);

                                    return (
                                        <tr
                                            key={m.tracker.id}
                                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                                        >
                                            {/* Rank */}
                                            <td className="py-3.5 px-3 font-mono font-bold text-slate-400 dark:text-slate-500">
                                                #{idx + 1}
                                            </td>

                                            {/* Tracker Info */}
                                            <td className="py-3.5 px-3 whitespace-nowrap">
                                                <div className="flex items-center gap-2.5">
                                                    <TrackerAvatar
                                                        slug={m.tracker.slug} label={m.tracker.definition?.abbr}
                                                        name={m.tracker.name}
                                                        size="sm"
                                                        className="rounded-lg shadow-2xs"
                                                    />
                                                    <div>
                                                        <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                                                            {m.tracker.name}
                                                        </div>
                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                            <span
                                                                className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                                                                    m.category === "star_performer"
                                                                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400 ring-1 ring-emerald-500/20"
                                                                        : m.category === "bonus_harvester"
                                                                        ? "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400 ring-1 ring-amber-500/20"
                                                                        : m.category === "swarm_mover"
                                                                        ? "bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-400 ring-1 ring-sky-500/20"
                                                                        : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                                                }`}
                                                            >
                                                                {m.categoryLabel}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Seed Footprint */}
                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-bold text-slate-800 dark:text-slate-200">
                                                    {bytesToString(m.seedsize ?? 0, settings.unitSystem)}
                                                </div>
                                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                                    {m.seedingCount != null ? `${m.seedingCount.toLocaleString()} torrents` : "—"}
                                                </div>
                                            </td>

                                            {/* Upload */}
                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                                                    {m.uploadDelta != null && m.uploadDelta > 0
                                                        ? `+${bytesToString(m.uploadDelta, settings.unitSystem)}`
                                                        : "0 B"}
                                                </div>
                                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                                    {m.trafficPeriodPerTB != null && m.trafficPeriodPerTB > 0
                                                        ? `+${bytesToString(Math.round(m.trafficPeriodPerTB), settings.unitSystem)} / ${tbUnitLabel} seeded`
                                                        : `0 B / ${tbUnitLabel} seeded`}
                                                </div>
                                            </td>

                                            {/* Bonus Buffer */}
                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                                    {m.bpBufferDelta != null && m.bpBufferDelta > 0
                                                        ? `+${bytesToString(m.bpBufferDelta, settings.unitSystem)}`
                                                        : m.bpDelta != null && m.bpDelta > 0
                                                        ? `+${Math.round(m.bpDelta).toLocaleString()} BP`
                                                        : "—"}
                                                </div>
                                                <div className="text-[11px] text-slate-400 dark:text-slate-500">
                                                    {m.bonusPeriodPerTB != null && m.bonusPeriodPerTB > 0
                                                        ? `+${bytesToString(Math.round(m.bonusPeriodPerTB), settings.unitSystem)} / ${tbUnitLabel} seeded`
                                                        : m.bpYieldPerGBDay != null && m.bpYieldPerGBDay > 0
                                                        ? `+${(m.bpYieldPerGBDay * durationDays).toFixed(1)} BP/GB seeded`
                                                        : "—"}
                                                </div>
                                            </td>

                                            {/* Total Buffer */}
                                            <td className="py-3.5 px-3 text-right whitespace-nowrap">
                                                <div className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                                                    {totalGenerated > 0
                                                        ? `+${bytesToString(totalGenerated, settings.unitSystem)}`
                                                        : "0 B"}
                                                </div>
                                                <div className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 font-medium">
                                                    {primaryPeriodPerTB > 0
                                                        ? `+${bytesToString(Math.round(primaryPeriodPerTB), settings.unitSystem)} / ${tbUnitLabel} seeded`
                                                        : `0 B / ${tbUnitLabel} seeded`}
                                                </div>
                                            </td>

                                            {/* Grade */}
                                            <td className="py-3.5 px-3 text-center whitespace-nowrap">
                                                <span
                                                    className={`inline-block font-black text-xs px-2.5 py-1 rounded-lg border ${
                                                        m.efficiencyGrade === "A+"
                                                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                                            : m.efficiencyGrade === "A"
                                                            ? "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/30"
                                                            : m.efficiencyGrade === "B"
                                                            ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                                                            : m.efficiencyGrade === "C"
                                                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                                            : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                                                    }`}
                                                >
                                                    {m.efficiencyGrade ?? "—"}
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })
                            ) : (
                                <tr>
                                    <td colSpan={7} className="py-8 text-center text-slate-400 dark:text-slate-500">
                                        No trackers match the current filter.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Untracked Storage Notice */}
                {untrackedTrackers.length > 0 && (
                    <div className="mt-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/30 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                        <div className="font-bold text-slate-700 dark:text-slate-300">
                            Excluded from yield analysis ({untrackedTrackers.length} trackers):
                        </div>
                        <p className="text-slate-500 dark:text-slate-400">
                            {untrackedTrackers.map((u) => u.tracker.name).join(", ")} do not currently report active seed size. Install userscript scrapers or update definitions to enable storage yield metrics.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
