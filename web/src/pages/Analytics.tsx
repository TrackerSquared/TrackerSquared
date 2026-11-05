import { getTrackersWithStats } from "../api/tracker";
import { BackLink } from "../components/common/BackLink";
import queryCache from "../utils/cache";
import type { QueryRange, TrackerWithStats } from "../types/tracker";
import type { AnalyticsTab, SourceBreakdown } from "../types/analytics";
import { AnalyticsHeader } from "../components/analytics/AnalyticsHeader";
import { FleetSummaryDeck } from "../components/analytics/FleetSummaryDeck";
import { AnalyticsTabs } from "../components/analytics/AnalyticsTabs";
import { PortfolioDistributionTab } from "../components/analytics/PortfolioDistributionTab";
import { ComparativeLeaderboardTab } from "../components/analytics/ComparativeLeaderboardTab";
import { SeedingEfficiencyTab } from "../components/analytics/SeedingEfficiencyTab";
import { RatioDefenseTab } from "../components/analytics/RatioDefenseTab";
import { HistoricalTrendsTab } from "../components/analytics/HistoricalTrendsTab";
import { ProgressionTimelineTab } from "../components/analytics/timeline/ProgressionTimelineTab";
import { fetchSourceDataPointCounts } from "../api/analytics";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { analyticsRangeParam, normalizeQueryRange, rangeFromSetting } from "../utils/ranges";
import { useQuery } from "../hooks/useQuery";
import { useUrlState } from "../hooks/useUrlState";
import { dateTimeParam, oneOfParam, optionalParam } from "../utils/viewState";
import { ANALYTICS_TAB_PARAMS } from "../components/analytics/tabParams";

const TAB_PARAM = oneOfParam<AnalyticsTab>(["portfolio", "comparative", "efficiency", "defense", "trends", "timeline"]);
// A custom range has no end until one is chosen; null leaves it out.
const BOUND_PARAM = optionalParam(dateTimeParam);

interface AnalyticsData {
    stats: TrackerWithStats[];
    stats7d: TrackerWithStats[];
    sources: SourceBreakdown;
    fetchedAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Where a preset range starts, for counting data points. All-time has no
// start.
function presetStart(range: QueryRange, now: Date): Date | undefined {
    const days = { "1d": 1, "1w": 7, "1M": 30 }[normalizeQueryRange(range) as "1d" | "1w" | "1M"];
    return days ? new Date(now.getTime() - days * DAY_MS) : undefined;
}

async function fetchAnalytics(range: QueryRange, from: Date | undefined, to: Date | undefined, forceRefresh: boolean): Promise<AnalyticsData> {
    const countFrom = from ?? presetStart(range, new Date());
    const [stats, sources, stats7d] = await Promise.all([
        getTrackersWithStats({ range, from, to, forceRefresh }),
        fetchSourceDataPointCounts(countFrom, to, forceRefresh),
        // The 7-day figures the deck shows beside any range.
        normalizeQueryRange(range) === "1w" && !from ? null : getTrackersWithStats({ range: "1w", forceRefresh }),
    ]);
    return { stats, stats7d: stats7d ?? stats, sources, fetchedAt: new Date() };
}

export function Analytics() {
    const { settings } = useSettings();
    const defaultRange = rangeFromSetting(settings.defaultDashboardRange);

    // The tab, range and custom dates live in the URL. A custom range is
    // ?from=&to= and replaces the preset range.
    const [activeTab, setActiveTab] = useUrlState("tab", TAB_PARAM, "portfolio", { history: "push" });
    const [presetRange, setPresetRange] = useUrlState("range", analyticsRangeParam, defaultRange);
    const [fromParam, setFrom] = useUrlState("from", BOUND_PARAM, null);
    const [toParam, setTo] = useUrlState("to", BOUND_PARAM, null);
    const customFrom = fromParam ?? undefined;
    const customTo = fromParam ? toParam ?? undefined : undefined;
    const range: QueryRange = customFrom ? "" : presetRange;

    const iso = (d?: Date) => d?.toISOString() ?? "";
    const { data, isLoading, isUpdating, error, refetch } = useQuery<AnalyticsData>(
        `analytics:page:${normalizeQueryRange(range)}:${iso(customFrom)}:${iso(customTo)}`,
        () => fetchAnalytics(range, customFrom, customTo, false),
        { keepPreviousData: true }
    );
    const trackersWithStats = data?.stats ?? [];

    const handleTabChange = (tab: AnalyticsTab) => {
        if (tab !== activeTab) setActiveTab(tab, { clear: ANALYTICS_TAB_PARAMS });
    };

    const handleRangeChange = (newRange: QueryRange) => {
        setPresetRange(newRange, { clear: ["from", "to"] });
    };

    const handleCustomRangeApply = (from: Date, to: Date) => {
        setFrom(from, { clear: ["range"] });
        setTo(to);
    };

    const handleRefresh = async () => {
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        queryCache.invalidate("analytics");
        await refetch(true);
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Only after an in-app link here, not from the navbar */}
            <BackLink />
            {/* Header & Preset Switcher */}
            <AnalyticsHeader
                range={range}
                onRangeChange={handleRangeChange}
                customFrom={customFrom}
                customTo={customTo}
                onCustomRangeApply={handleCustomRangeApply}
                onRefresh={handleRefresh}
                isUpdating={isUpdating}
                lastUpdated={data?.fetchedAt}
            />

            {/* Error Banner */}
            {error && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between">
                    <div>
                        <strong className="font-bold">Error loading analytics: </strong>
                        <span>{error.message || "Failed to load analytics fleet statistics"}</span>
                    </div>
                    <button
                        type="button"
                        onClick={handleRefresh}
                        className="px-3 py-1 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 cursor-pointer"
                    >
                        Retry
                    </button>
                </div>
            )}

            {isLoading ? (
                /* Skeleton Loading State */
                <div className="space-y-8 animate-pulse">
                    {/* Fleet Deck Skeleton */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <div key={i} className="h-28 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                                <div className="h-3 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
                                <div className="h-7 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                                <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded" />
                            </div>
                        ))}
                    </div>

                    {/* Tab Switcher Skeleton */}
                    <div className="h-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800" />

                    {/* Tab Body Skeleton */}
                    <div className="h-96 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
                        <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                        <div className="h-72 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
                    </div>
                </div>
            ) : trackersWithStats.length === 0 ? (
                /* Empty State */
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
                    <svg className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5m.75-9l3-3 2.25 2.25L15 6" />
                    </svg>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">No trackers found</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                        You haven't configured any trackers yet. Add your trackers from the Dashboard to start tracking cross-tracker fleet analytics.
                    </p>
                </div>
            ) : (
                /* Main Analytics Content */
                <div className="space-y-8">
                    {/* 1. Fleet KPI Deck (8 summary cards) */}
                    <WidgetErrorBoundary widgetName="Fleet KPI Deck">
                        <FleetSummaryDeck
                            trackersWithStats={trackersWithStats}
                            trackersWith7dStats={data?.stats7d}
                            range={range}
                            sourceBreakdown={data?.sources}
                        />
                    </WidgetErrorBoundary>

                    {/* 2. Tabbed Navigation Bar */}
                    <AnalyticsTabs
                        activeTab={activeTab}
                        onTabChange={handleTabChange}
                    />

                    {/* 3. Active Tab Content Pane */}
                    <WidgetErrorBoundary widgetName="Analytics Charts">
                        <div>
                            {activeTab === "portfolio" && (
                                <PortfolioDistributionTab
                                    trackersWithStats={trackersWithStats}
                                />
                            )}

                            {activeTab === "comparative" && (
                                <ComparativeLeaderboardTab
                                    trackersWithStats={trackersWithStats}
                                    range={range}
                                />
                            )}

                            {activeTab === "efficiency" && (
                                <SeedingEfficiencyTab
                                    trackersWithStats={trackersWithStats}
                                    range={range}
                                />
                            )}

                            {activeTab === "defense" && (
                                <RatioDefenseTab
                                    trackersWithStats={trackersWithStats}
                                />
                            )}

                            {activeTab === "trends" && (
                                <HistoricalTrendsTab
                                    trackersWithStats={trackersWithStats}
                                    range={range}
                                    customFrom={customFrom}
                                    customTo={customTo}
                                />
                            )}

                            {activeTab === "timeline" && (
                                <ProgressionTimelineTab
                                    trackersWithStats={trackersWithStats}
                                />
                            )}
                        </div>
                    </WidgetErrorBoundary>
                </div>
            )}
        </div>
    );
}
export default Analytics;
