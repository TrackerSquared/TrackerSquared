import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import type { QueryRange, TrackerWithStats } from "../../types/tracker";
import { calculatePortfolioShares, formatShareValue } from "../../api/analytics";
import type { PortfolioShareItem, ShareMetric } from "../../types/analytics";
import { useUrlState } from "../../hooks/useUrlState";
import { oneOfParam } from "../../utils/viewState";
import { useSettings } from "../../context/SettingsContext";
import { trackerPath } from "../../utils/trackers";
import { RangePills } from "../common/RangePills";
import { ChartTooltip, ChartTooltipRow } from "../charts/ChartTooltip";
import { Card } from "../ui/Card";
import { SectionCard } from "../ui/SectionCard";

const METRIC_PARAM = oneOfParam<ShareMetric>([
    "upload", "download", "bonus_points", "bonus_points_buffer", "seedsize", "seedsize_delta", "seeding", "seeding_delta",
]);

interface PortfolioDistributionTabProps {
    trackersWithStats: TrackerWithStats[];
    range: QueryRange;
}

interface MetricOption {
    value: ShareMetric;
    label: string;
    title: string;
}

// The tracker name, plus its abbreviation when it has a different one.
function TrackerName({ name, abbr }: { name: string; abbr: string }) {
    return (
        <>
            <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{name}</span>
            {abbr !== name && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                    {abbr}
                </span>
            )}
        </>
    );
}

export function PortfolioDistributionTab({ trackersWithStats, range }: PortfolioDistributionTabProps) {
    const { settings } = useSettings();
    const navigate = useNavigate();
    const [selectedMetric, setSelectedMetric] = useUrlState("metric", METRIC_PARAM, "upload");

    // Change metrics cover the selected range. Current has no range, so
    // they cover everything recorded since tracking began.
    const span = range === "all" ? "since tracking began" : "over the selected range";
    const metricOptions: MetricOption[] = useMemo(() => [
        { value: "upload", label: "Upload", title: `Uploaded ${span}` },
        { value: "download", label: "Download", title: `Downloaded ${span}` },
        settings.combineBonusAndBuffer
            ? { value: "bonus_points_buffer", label: "Bonus Buffer", title: `Bonus points earned ${span}, as upload buffer` }
            : { value: "bonus_points", label: "Bonus Points", title: `Bonus points earned ${span}` },
        { value: "seedsize", label: "Seed Size", title: "Seed size now" },
        { value: "seedsize_delta", label: "Seed Size Change", title: `Change in seed size ${span}` },
        { value: "seeding", label: "Torrents", title: "Torrents seeding now" },
        { value: "seeding_delta", label: "Torrents Change", title: `Change in torrents seeding ${span}` },
    ], [settings.combineBonusAndBuffer, span]);

    // Bonus Points and Bonus Buffer are one slot; follow the setting if the
    // URL names the other one.
    const activeMetric: ShareMetric = useMemo(() => {
        if (selectedMetric === "bonus_points" && settings.combineBonusAndBuffer) return "bonus_points_buffer";
        if (selectedMetric === "bonus_points_buffer" && !settings.combineBonusAndBuffer) return "bonus_points";
        return selectedMetric;
    }, [selectedMetric, settings.combineBonusAndBuffer]);
    const option = metricOptions.find((m) => m.value === activeMetric) ?? metricOptions[0];

    const shareData = useMemo(
        () => calculatePortfolioShares(trackersWithStats, activeMetric, settings.unitSystem),
        [trackersWithStats, activeMetric, settings.unitSystem]
    );

    const pieItems = useMemo(() => shareData.items.filter((item) => item.value > 0), [shareData.items]);
    const shrunkCount = shareData.items.filter((item) => item.value < 0).length;
    // How much of the total the three largest trackers hold.
    const topThreeShare = pieItems.length > 3 ? pieItems.slice(0, 3).reduce((sum, item) => sum + item.percentage, 0) : null;

    return (
        <div className="space-y-6">
            <RangePills presets={metricOptions} value={activeMetric} onChange={setSelectedMetric} />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Donut. It keeps one size whatever the metric, and stays in
                    view beside a long list. */}
                <Card className="lg:col-span-5 lg:sticky lg:top-22 p-6 flex flex-col items-center">
                    <div className="text-center space-y-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {option.label}
                        </span>
                        <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                            {formatShareValue(shareData.total, activeMetric, settings.unitSystem)}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{option.title}</p>
                    </div>

                    <div className="w-full h-64 sm:h-72 flex items-center justify-center">
                        {shareData.items.length === 0 ? (
                            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium text-center max-w-xs">
                                No active tracker reports {option.label.toLowerCase()}.
                            </p>
                        ) : pieItems.length === 0 ? (
                            <p className="text-xs text-slate-400 dark:text-slate-500 font-medium text-center max-w-xs leading-relaxed">
                                Every reporting tracker is at zero or below, so there is nothing to chart.
                            </p>
                        ) : (
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload?.length) return null;
                                            const item = payload[0].payload as PortfolioShareItem;
                                            return (
                                                <ChartTooltip
                                                    title={
                                                        <>
                                                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                                                            <span className="truncate">{item.name}</span>
                                                        </>
                                                    }
                                                    aside={`${item.percentage.toFixed(1)}%`}
                                                >
                                                    <ChartTooltipRow label={option.label} value={item.formattedValue} />
                                                </ChartTooltip>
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
                                            <Cell
                                                key={entry.trackerId}
                                                fill={entry.color}
                                                className="cursor-pointer outline-none"
                                                onClick={() => navigate(trackerPath(entry))}
                                            />
                                        ))}
                                    </Pie>
                                </PieChart>
                            </ResponsiveContainer>
                        )}
                    </div>

                    {(topThreeShare != null || shrunkCount > 0) && (
                        <div className="text-center text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                            {topThreeShare != null && (
                                <p>
                                    Top 3 trackers hold{" "}
                                    <span className="font-semibold text-slate-700 dark:text-slate-200">{topThreeShare.toFixed(0)}%</span>{" "}
                                    of the total
                                </p>
                            )}
                            {shrunkCount > 0 && (
                                <p>
                                    {shrunkCount} {shrunkCount === 1 ? "tracker went" : "trackers went"} down and{" "}
                                    {shrunkCount === 1 ? "is" : "are"} left out of the total
                                </p>
                            )}
                        </div>
                    )}
                </Card>

                {/* Every active tracker gets a row, reporting or not, so the
                    list keeps its length when the metric changes. */}
                <SectionCard
                    className="lg:col-span-7"
                    title="By tracker"
                    badge={
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                            {shareData.reportingCount} of {shareData.totalTrackersCount} reporting
                        </span>
                    }
                >
                    <div className="space-y-3">
                        {shareData.items.map((item) => (
                            <Link
                                key={item.trackerId}
                                to={trackerPath(item)}
                                className="block p-3 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700 transition-all space-y-2"
                            >
                                <div className="flex items-center justify-between gap-3 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-3 h-3 rounded-full shrink-0 shadow-2xs" style={{ backgroundColor: item.color }} />
                                        <TrackerName name={item.name} abbr={item.abbr} />
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                        <span className="font-black text-slate-900 dark:text-slate-100 tabular-nums">{item.formattedValue}</span>
                                        <span className="font-bold text-slate-500 dark:text-slate-400 text-[11px] w-12 text-right tabular-nums">
                                            {item.percentage.toFixed(1)}%
                                        </span>
                                    </div>
                                </div>
                                <div className="w-full h-1.5 bg-slate-200/80 dark:bg-slate-700 rounded-full overflow-hidden">
                                    <div
                                        className="h-full rounded-full transition-all duration-500"
                                        style={{ width: `${item.percentage}%`, backgroundColor: item.color }}
                                    />
                                </div>
                            </Link>
                        ))}

                        {shareData.unreportedTrackers.map((t) => (
                            <Link
                                key={t.trackerId}
                                to={trackerPath(t)}
                                title={`${t.name} does not report ${option.label.toLowerCase()}`}
                                className="block p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 opacity-60 hover:opacity-100 transition-all space-y-2"
                            >
                                <div className="flex items-center justify-between gap-3 text-xs">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-3 h-3 rounded-full shrink-0 bg-slate-300 dark:bg-slate-600" />
                                        <TrackerName name={t.name} abbr={t.abbr} />
                                    </div>
                                    <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 shrink-0">Not reported</span>
                                </div>
                                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full" />
                            </Link>
                        ))}
                    </div>
                </SectionCard>
            </div>
        </div>
    );
}
