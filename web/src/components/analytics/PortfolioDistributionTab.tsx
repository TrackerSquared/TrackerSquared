import { useMemo } from "react";
import {
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    Tooltip,
} from "recharts";
import type { TrackerWithStats } from "../../types/tracker";
import { calculatePortfolioShares } from "../../api/analytics";
import type { ShareMetric } from "../../types/analytics";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam } from "../../utils/viewState";

const METRIC_PARAM = oneOfParam<ShareMetric>([
    "upload", "download", "bonus_points", "bonus_points_buffer", "seedsize", "seedsize_delta", "seeding", "seeding_delta",
]);
import { useSettings } from "../../context/SettingsContext";
import { bytesToString } from "../../utils/format";

interface PortfolioDistributionTabProps {
    trackersWithStats: TrackerWithStats[];
}

export function PortfolioDistributionTab({
    trackersWithStats,
}: PortfolioDistributionTabProps) {
    const { settings } = useSettings();
    const [selectedMetric, setSelectedMetric] = useUrlState("metric", METRIC_PARAM, "upload");

    const metricOptions: Array<{ id: ShareMetric; label: string; description: string }> = useMemo(() => [
        { id: "upload", label: "Upload Share", description: "Bandwidth uploaded in period" },
        { id: "download", label: "Download Share", description: "Bandwidth downloaded in period" },
        ...(settings.combineBonusAndBuffer
            ? [{ id: "bonus_points_buffer" as ShareMetric, label: "Bonus Buffer", description: "Converted bonus buffer generated in period" }]
            : [{ id: "bonus_points" as ShareMetric, label: "Bonus Points", description: "BP earned in period" }]),
        { id: "seedsize", label: "Seed Size", description: "Current disk footprint" },
        { id: "seedsize_delta", label: "Storage Growth", description: "Net disk space added in period" },
        { id: "seeding", label: "Seeding Swarms", description: "Current active torrents" },
        { id: "seeding_delta", label: "Swarms Change", description: "Net torrents added in period" },
    ], [settings.combineBonusAndBuffer]);

    // Synchronize selectedMetric if settings change
    const activeMetric: ShareMetric = useMemo(() => {
        if (selectedMetric === "bonus_points" && settings.combineBonusAndBuffer) {
            return "bonus_points_buffer";
        }
        if (selectedMetric === "bonus_points_buffer" && !settings.combineBonusAndBuffer) {
            return "bonus_points";
        }
        return selectedMetric;
    }, [selectedMetric, settings.combineBonusAndBuffer]);

    const shareData = useMemo(() => {
        return calculatePortfolioShares(trackersWithStats, activeMetric, settings.unitSystem);
    }, [trackersWithStats, activeMetric, settings.unitSystem]);

    const pieItems = useMemo(() => {
        return shareData.items.filter((item) => item.value > 0);
    }, [shareData.items]);

    const formattedTotal = useMemo(() => {
        if (
            activeMetric === "seedsize" ||
            activeMetric === "seedsize_delta" ||
            activeMetric === "upload" ||
            activeMetric === "download" ||
            activeMetric === "bonus_points_buffer"
        ) {
            if (activeMetric === "upload" || activeMetric === "download" || activeMetric === "seedsize_delta" || activeMetric === "bonus_points_buffer") {
                return shareData.total === 0
                    ? "0 B"
                    : `+${bytesToString(shareData.total, settings.unitSystem)}`;
            }
            return bytesToString(shareData.total, settings.unitSystem);
        }
        if (activeMetric === "seeding" || activeMetric === "seeding_delta") {
            if (activeMetric === "seeding_delta") {
                return shareData.total === 0
                    ? "0 swarms"
                    : `+${shareData.total.toLocaleString()} swarms`;
            }
            return `${shareData.total.toLocaleString()} swarms`;
        }
        return `+${Math.round(shareData.total).toLocaleString()} BP`;
    }, [shareData.total, activeMetric, settings.unitSystem]);

    return (
        <div className="space-y-6">
            {/* Metric Switcher Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                    {metricOptions.map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedMetric(opt.id)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                                activeMetric === opt.id
                                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                            }`}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Showing distribution for <span className="font-bold text-slate-800 dark:text-slate-200">{shareData.reportingCount} of {shareData.totalTrackersCount}</span> active trackers
                </div>
            </div>

            {/* Main Visual Section: Donut + Breakdown List */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Donut Chart Card */}
                <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col items-center justify-center min-h-85">
                    <div className="text-center mb-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {metricOptions.find((m) => m.id === activeMetric)?.label} Distribution
                        </span>
                        <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight mt-1">
                            {formattedTotal}
                        </div>
                    </div>

                    {shareData.items.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500 font-medium">
                            No active trackers reporting {selectedMetric.replace("_", " ")} data.
                        </div>
                    ) : pieItems.length === 0 ? (
                        <div className="py-12 text-center text-xs text-slate-400 dark:text-slate-500 font-medium max-w-xs leading-relaxed">
                            No net activity ({formattedTotal}) recorded across reporting trackers in this period.
                        </div>
                    ) : (
                        <div className="w-full h-64 sm:h-72">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload || !payload.length) return null;
                                            const item = payload[0].payload as (typeof shareData.items)[0];
                                            return (
                                                <div className="bg-slate-900/95 dark:bg-slate-800/95 backdrop-blur-md text-white px-3.5 py-2.5 rounded-xl shadow-xl border border-slate-800 dark:border-slate-700 text-xs min-w-44 space-y-1">
                                                    <div className="flex items-center justify-between gap-2 font-bold border-b border-slate-800 dark:border-slate-700 pb-1">
                                                        <span className="flex items-center gap-1.5">
                                                            <span
                                                                className="w-2.5 h-2.5 rounded-full"
                                                                style={{ backgroundColor: item.color }}
                                                            ></span>
                                                            {item.name} ({item.abbr})
                                                        </span>
                                                        <span>{item.percentage.toFixed(1)}%</span>
                                                    </div>
                                                    <div className="text-slate-300 font-semibold pt-0.5">
                                                        {item.formattedValue}
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                    <Pie
                                        data={pieItems}
                                        dataKey="value"
                                        nameKey="name"
                                        cx="50%"
                                        cy="50%"
                                        innerRadius="62%"
                                        outerRadius="88%"
                                        paddingAngle={3}
                                        stroke="currentColor"
                                        className="text-white dark:text-slate-900"
                                        strokeWidth={2}
                                    >
                                        {pieItems.map((entry) => (
                                            <Cell key={entry.trackerId} fill={entry.color} />
                                        ))}
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    )}

                    {/* Coverage Notice */}
                    {shareData.unreportedTrackers.length > 0 && (
                        <div className="mt-2 text-center text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-3 py-1.5 rounded-xl border border-amber-200/60 dark:border-amber-800/60 max-w-sm">
                            <span className="font-semibold">Not reported by:</span> {shareData.unreportedTrackers.join(", ")}
                        </div>
                    )}
                </div>

                {/* Right Side: Detailed Share Breakdown Table & Source Ingestion */}
                <div className="lg:col-span-7 space-y-6">
                    {/* Share Breakdown Cards */}
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                Portfolio Share Breakdown
                            </span>
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                {shareData.items.length} Trackers
                            </span>
                        </div>

                        <div className="space-y-3">
                            {shareData.items.map((item) => (
                                <div
                                    key={item.trackerId}
                                    className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-slate-200 dark:hover:border-slate-700 transition-all space-y-2"
                                >
                                    <div className="flex items-center justify-between text-xs">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className="w-3 h-3 rounded-full shrink-0 shadow-2xs"
                                                style={{ backgroundColor: item.color }}
                                            ></span>
                                            <span className="font-bold text-slate-800 dark:text-slate-200">{item.name}</span>
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                                {item.abbr}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="font-black text-slate-900 dark:text-slate-100">{item.formattedValue}</span>
                                            <span className="font-bold text-slate-500 dark:text-slate-400 text-[11px] w-12 text-right">
                                                {item.percentage.toFixed(1)}%
                                            </span>
                                        </div>
                                    </div>

                                    {/* Progress Bar */}
                                    <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden">
                                        <div
                                            className="h-full rounded-full transition-all duration-500"
                                            style={{
                                                width: `${item.percentage}%`,
                                                backgroundColor: item.color,
                                            }}
                                        ></div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
