import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { TrackerWithStats } from "../../types/tracker";
import type { RatioRiskTier } from "../../types/analytics";
import { calculateRatioSafety } from "../../api/analytics";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { SOURCE_LABELS } from "../../utils/sources";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam, stringParam } from "../../utils/viewState";

const TIER_PARAM = oneOfParam<RatioRiskTier | "all">(["all", "critical", "watch", "fortified"]);

interface RatioDefenseTabProps {
    trackersWithStats: TrackerWithStats[];
}

export function RatioDefenseTab({ trackersWithStats }: RatioDefenseTabProps) {
    const { settings } = useSettings();
    const [selectedTier, setSelectedTier] = useUrlState("tier", TIER_PARAM, "all");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");

    const safetyStatuses = useMemo(() => {
        return calculateRatioSafety(trackersWithStats);
    }, [trackersWithStats]);

    // Tier counts
    const counts = useMemo(() => {
        const c = {
            all: safetyStatuses.length,
            critical: 0,
            watch: 0,
            fortified: 0,
            stale: 0,
        };
        safetyStatuses.forEach((s) => {
            c[s.riskTier]++;
            if (s.isStale) c.stale++;
        });
        return c;
    }, [safetyStatuses]);

    // Filtered statuses
    const filteredStatuses = useMemo(() => {
        return safetyStatuses.filter((s) => {
            if (selectedTier !== "all" && s.riskTier !== selectedTier) {
                return false;
            }
            if (searchQuery.trim()) {
                const q = searchQuery.toLowerCase().trim();
                const nameMatch = s.tracker.name.toLowerCase().includes(q);
                const abbrMatch = trackerLabel(s.tracker).toLowerCase().includes(q);
                if (!nameMatch && !abbrMatch) return false;
            }
            return true;
        });
    }, [safetyStatuses, selectedTier, searchQuery]);

    return (
        <div className="space-y-6">
            {/* Header / Intro Banner */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                    </svg>
                    <span>Ratio Defense & Account Runway</span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight">
                    Buffer to Danger: Know exactly how much you can leech before risking warning or ban
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
                    Calculates your exact headroom against site-mandated minimum ratios:{" "}
                    <code className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded text-xs font-mono">
                        Buffer = (Upload / Required Ratio) - Download
                    </code>
                    . Also monitors account inactivity so you never risk pruning on dormant trackers.
                </p>
            </div>

            {/* Top Tier Metrics Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Critical */}
                <button
                    type="button"
                    onClick={() => setSelectedTier(selectedTier === "critical" ? "all" : "critical")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        selectedTier === "critical"
                            ? "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/70 dark:bg-rose-950/40 shadow-xs"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">Critical</span>
                        <span className={`w-2.5 h-2.5 rounded-full ${counts.critical > 0 ? "bg-rose-500 animate-pulse" : "bg-slate-300 dark:bg-slate-700"}`} />
                    </div>
                    <div className="mt-2 text-2xl font-black text-rose-600 dark:text-rose-400 tracking-tight">
                        {counts.critical}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Below required ratio or safety margin &lt; 0.20
                    </p>
                </button>

                {/* Watch */}
                <button
                    type="button"
                    onClick={() => setSelectedTier(selectedTier === "watch" ? "all" : "watch")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        selectedTier === "watch"
                            ? "border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/70 dark:bg-amber-950/40 shadow-xs"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Watch</span>
                        <span className={`w-2.5 h-2.5 rounded-full ${counts.watch > 0 ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-700"}`} />
                    </div>
                    <div className="mt-2 text-2xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                        {counts.watch}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Ratio &lt; 1.10 or safety margin &lt; 0.50
                    </p>
                </button>

                {/* Fortified */}
                <button
                    type="button"
                    onClick={() => setSelectedTier(selectedTier === "fortified" ? "all" : "fortified")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        selectedTier === "fortified"
                            ? "border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/70 dark:bg-emerald-950/40 shadow-xs"
                            : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Fortified</span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    </div>
                    <div className="mt-2 text-2xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                        {counts.fortified}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        Ratio &ge; 1.10 and safety margin &ge; 0.50
                    </p>
                </button>

                {/* Inactive / Stale Alert */}
                <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">Sync Health</span>
                        <span className={`w-2.5 h-2.5 rounded-full ${counts.stale > 0 ? "bg-amber-500 animate-pulse" : "bg-emerald-500"}`} />
                    </div>
                    <div className="mt-2 text-2xl font-black text-slate-800 dark:text-slate-200 tracking-tight">
                        {counts.stale}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {counts.stale > 0
                            ? `${counts.stale} tracker(s) not synced in 14+ days`
                            : "All trackers synced recently"}
                    </p>
                </div>
            </div>

            {/* Filter Bar & Search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                    <button
                        type="button"
                        onClick={() => setSelectedTier("all")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                            selectedTier === "all"
                                ? "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs"
                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200/80 dark:hover:bg-slate-700"
                        }`}
                    >
                        All Trackers ({counts.all})
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedTier("critical")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                            selectedTier === "critical"
                                ? "bg-rose-600 dark:bg-rose-500 text-white shadow-2xs"
                                : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-100/80 dark:hover:bg-rose-900/50"
                        }`}
                    >
                        Critical ({counts.critical})
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedTier("watch")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                            selectedTier === "watch"
                                ? "bg-amber-600 dark:bg-amber-500 text-white shadow-2xs"
                                : "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 hover:bg-amber-100/80 dark:hover:bg-amber-900/50"
                        }`}
                    >
                        Watch ({counts.watch})
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedTier("fortified")}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer whitespace-nowrap ${
                            selectedTier === "fortified"
                                ? "bg-emerald-600 dark:bg-emerald-500 text-white shadow-2xs"
                                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50"
                        }`}
                    >
                        Fortified ({counts.fortified})
                    </button>
                </div>

                <div className="relative min-w-[200px]">
                    <svg
                        className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="2"
                        stroke="currentColor"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
                    </svg>
                    <input
                        type="text"
                        placeholder="Search trackers..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                </div>
            </div>

            {/* Defense Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredStatuses.map((s) => {
                    const req = s.requiredRatio;
                    const curRatioText = !Number.isFinite(s.currentRatio)
                        ? "∞"
                        : s.currentRatio > 0
                        ? s.currentRatio.toFixed(2)
                        : "0.00";
                    const reqRatioText = s.isAssumedRatio
                        ? "1.00 (Default)"
                        : req != null
                        ? req.toFixed(2)
                        : "1.00 (Default)";

                    return (
                        <div
                            key={s.tracker.id}
                            className={`p-5 rounded-2xl border transition-all space-y-4 bg-white dark:bg-slate-900 ${
                                s.riskTier === "critical"
                                    ? "border-rose-300 dark:border-rose-900/50 shadow-rose-100/50 dark:shadow-none shadow-sm"
                                    : s.riskTier === "watch"
                                    ? "border-amber-300 dark:border-amber-900/50 shadow-amber-100/50 dark:shadow-none shadow-sm"
                                    : "border-slate-200 dark:border-slate-800 shadow-xs"
                            }`}
                        >
                            {/* Card Top: Avatar, Name, Tier Badge */}
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                    <TrackerAvatar
                                        slug={s.tracker.slug} label={s.tracker.definition?.abbr}
                                        name={s.tracker.name}
                                        size="md"
                                        className="rounded-xl shadow-2xs"
                                    />
                                    <div>
                                        <Link
                                            to={trackerPath(s.tracker)}
                                            className="font-black text-slate-900 dark:text-slate-100 text-sm sm:text-base hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5 group"
                                        >
                                            <span>{s.tracker.name}</span>
                                            <svg className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                                            </svg>
                                        </Link>
                                        <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                                            {trackerLabel(s.tracker)} • {s.sources.length
                                                ? s.sources.map((src) => SOURCE_LABELS[src.source]).join(", ")
                                                : "No sources"}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-1.5">
                                    {s.emergencyBPReserveBytes != null && s.emergencyBPReserveBytes > 0 && (
                                        <span
                                            title={`Emergency redeemable BP buffer: ${bytesToString(s.emergencyBPReserveBytes, settings.unitSystem)}`}
                                            className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20 whitespace-nowrap flex items-center gap-1"
                                        >
                                            <span>⚡ +{bytesToString(s.emergencyBPReserveBytes, settings.unitSystem)} BP Buffer</span>
                                        </span>
                                    )}
                                    <span
                                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap ${
                                            s.riskTier === "critical"
                                                ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800/60"
                                                : s.riskTier === "watch"
                                                ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-800/60"
                                                : s.riskTier === "fortified"
                                                ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60"
                                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                                        }`}
                                    >
                                        {s.riskTierLabel}
                                    </span>
                                </div>
                            </div>

                            {/* Ratio Margin Bar */}
                            <div className="space-y-2 bg-slate-50/70 dark:bg-slate-800/30 p-3.5 rounded-xl border border-slate-100 dark:border-slate-800/80">
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                                        Current Ratio: <strong className="text-slate-900 dark:text-slate-100">{curRatioText}</strong>
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400 font-medium">
                                        Required: <strong className="text-slate-700 dark:text-slate-300">{reqRatioText}</strong>
                                    </span>
                                </div>

                                {req != null && req > 0 ? (
                                    <div className="space-y-1.5">
                                        <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full transition-all ${
                                                    s.riskTier === "critical"
                                                        ? "bg-rose-500"
                                                        : s.riskTier === "watch"
                                                        ? "bg-amber-500"
                                                        : "bg-emerald-500"
                                                }`}
                                                style={{
                                                    width: `${Math.min(
                                                        Math.max((s.currentRatio / (req * 2 || 1)) * 100, 6),
                                                        100
                                                    )}%`,
                                                }}
                                            />
                                        </div>
                                        <div className="flex items-center justify-between text-[11px]">
                                            <span>
                                                {s.riskTier === "critical" ? (
                                                    <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                                        {s.currentRatio < req
                                                            ? `Deficit: ${(req - s.currentRatio).toFixed(2)} below required`
                                                            : `Critical: Safety margin < 0.20 (+${s.ratioMargin?.toFixed(2)})`}
                                                    </span>
                                                ) : s.riskTier === "watch" ? (
                                                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                                        {s.currentRatio < 1.1
                                                            ? `Ratio below 1.10 (+${s.ratioMargin?.toFixed(2)} margin)`
                                                            : `Safety margin < 0.50 (+${s.ratioMargin?.toFixed(2)})`}
                                                    </span>
                                                ) : (
                                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                                        Healthy safety margin (+{s.ratioMargin?.toFixed(2)})
                                                    </span>
                                                )}
                                            </span>
                                            <span className="text-slate-400 dark:text-slate-500 font-medium">
                                                {s.currentRatio >= req * 2
                                                    ? `${(s.currentRatio / req).toFixed(1)}x required`
                                                    : `${Math.round((s.currentRatio / req) * 100)}% of required`}
                                            </span>
                                        </div>
                                    </div>
                                ) : req === 0 ? (
                                    <div className="space-y-1.5">
                                        <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                                            <div
                                                className={`h-full rounded-full ${
                                                    s.riskTier === "watch" ? "bg-amber-500" : "bg-emerald-500"
                                                }`}
                                                style={{ width: "100%" }}
                                            />
                                        </div>
                                        <div className="flex items-center justify-between text-[11px]">
                                            <span className={s.riskTier === "watch" ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-emerald-600 dark:text-emerald-400 font-semibold"}>
                                                {s.riskTier === "watch"
                                                    ? `Ratio below 1.10 (Req: 0.00)`
                                                    : `Required ratio is currently 0.00`}
                                            </span>
                                            <span className="text-slate-400 dark:text-slate-500 font-medium">
                                                Margin: +{curRatioText}
                                            </span>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                                        No mandatory ratio enforced.
                                    </div>
                                )}
                            </div>

                            {/* Key Stats: Buffer to Danger, Ratio Safety Margin & Emergency BP Reserve */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1 text-xs">
                                <div>
                                    <span className="text-slate-400 dark:text-slate-500 block text-[10px] font-semibold uppercase">
                                        {req != null && req > 0 ? "Buffer to Danger" : "Download Headroom"}
                                    </span>
                                    <span
                                        className={`font-black text-sm ${
                                            (s.bufferToDangerBytes ?? 0) < 0
                                                ? "text-rose-600 dark:text-rose-400"
                                                : "text-slate-900 dark:text-slate-100"
                                        }`}
                                    >
                                        {req === 0
                                            ? "∞ (Req 0.00)"
                                            : s.bufferToDangerBytes != null
                                            ? bytesToString(s.bufferToDangerBytes, settings.unitSystem)
                                            : "—"}
                                    </span>
                                </div>

                                <div>
                                    <span className="text-slate-400 dark:text-slate-500 block text-[10px] font-semibold uppercase">
                                        Ratio Safety Margin
                                    </span>
                                    <span
                                        className={`font-black text-sm ${
                                            s.ratioMargin != null && s.ratioMargin < 0
                                                ? "text-rose-600 dark:text-rose-400"
                                                : s.riskTier === "watch"
                                                ? "text-amber-600 dark:text-amber-400"
                                                : "text-emerald-600 dark:text-emerald-400"
                                        }`}
                                    >
                                        {s.ratioMargin != null
                                            ? `${s.ratioMargin >= 0 ? "+" : ""}${s.ratioMargin === Infinity ? "∞" : s.ratioMargin.toFixed(2)}`
                                            : "—"}
                                    </span>
                                </div>

                                <div>
                                    <span className="text-slate-400 dark:text-slate-500 block text-[10px] font-semibold uppercase">
                                        Emergency BP Reserve
                                    </span>
                                    <span className="font-black text-sm text-slate-900 dark:text-slate-100">
                                        {s.emergencyBPReserveBytes != null && s.emergencyBPReserveBytes > 0
                                            ? `+${bytesToString(s.emergencyBPReserveBytes, settings.unitSystem)}`
                                            : "—"}
                                    </span>
                                </div>
                            </div>

                            {/* Dormancy / Last Synced Health Footer */}
                            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-400 dark:text-slate-500">
                                <div className="flex items-center gap-1.5">
                                    <span
                                        className={`w-2 h-2 rounded-full ${
                                            s.daysSinceLastSync >= 30
                                                ? "bg-rose-500"
                                                : s.daysSinceLastSync >= 14
                                                ? "bg-amber-500"
                                                : "bg-emerald-500"
                                        }`}
                                    />
                                    <span>
                                        {s.daysSinceLastSync === 0
                                            ? "Synced today"
                                            : s.daysSinceLastSync === 1
                                            ? "Synced yesterday"
                                            : s.daysSinceLastSync < 999
                                            ? `Synced ${s.daysSinceLastSync} days ago`
                                            : "Never synced"}
                                    </span>
                                </div>

                                {s.daysSinceLastSync >= 30 && (
                                    <span className="text-rose-600 dark:text-rose-400 font-bold text-[10px] uppercase tracking-wider">
                                        ⚠️ Prune Risk
                                    </span>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {filteredStatuses.length === 0 && (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-400 dark:text-slate-500">
                    No trackers match the selected risk tier and search criteria.
                </div>
            )}
        </div>
    );
}
