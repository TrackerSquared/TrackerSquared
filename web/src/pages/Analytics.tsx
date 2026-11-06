import { getTrackersWithStats, trackersWithStatsKey } from "../api/tracker";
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
import { analyticsRangeParam, normalizeQueryRange, presetRangeStart, rangeFromSetting } from "../utils/ranges";
import { useQuery } from "../hooks/useQuery";
import { useUrlState } from "../hooks/useUrlState";
import { dateTimeParam, oneOfParam, optionalParam } from "../utils/viewState";
import { ANALYTICS_TAB_PARAMS } from "../components/analytics/tabParams";
import { ErrorBanner } from "../components/ui/ErrorBanner"
import { Card } from "../components/ui/Card";
import { PageShell } from "../components/ui/PageShell";
import { NoticeCard } from "../components/ui/NoticeCard";
import { PlusIcon } from "../components/ui/icons";
import { buttonClass } from "../components/ui/buttonStyles";
import { Link } from "react-router-dom";

const TAB_PARAM = oneOfParam<AnalyticsTab>(["portfolio", "comparative", "efficiency", "defense", "trends", "timeline"]);
// A custom range has no end until one is chosen; null leaves it out.
const BOUND_PARAM = optionalParam(dateTimeParam);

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
    // The stats share their cache entries with the dashboard and the other
    // pages, so arriving from them paints at once.
    const statsQuery = useQuery<TrackerWithStats[]>(
        trackersWithStatsKey({ range, from: customFrom, to: customTo }),
        () => getTrackersWithStats({ range, from: customFrom, to: customTo }),
        { keepPreviousData: true }
    );
    // The 7-day figures the deck shows beside any range. On the 1w preset this
    // is the same query as above, so it costs nothing extra.
    const stats7dQuery = useQuery<TrackerWithStats[]>(
        trackersWithStatsKey({ range: "1w" }),
        () => getTrackersWithStats({ range: "1w" })
    );
    const sourcesQuery = useQuery<SourceBreakdown>(
        `analytics:sources:${normalizeQueryRange(range)}:${iso(customFrom)}:${iso(customTo)}`,
        // Current has no start, so its count covers everything. A preset's
        // start is worked out when the fetch runs.
        () => fetchSourceDataPointCounts(customFrom ?? presetRangeStart(range, new Date()), customTo),
        { keepPreviousData: true }
    );

    const queries = [statsQuery, stats7dQuery, sourcesQuery];
    const data =
        statsQuery.data && stats7dQuery.data && sourcesQuery.data
            ? { stats: statsQuery.data, stats7d: stats7dQuery.data, sources: sourcesQuery.data }
            : undefined;
    const error = queries.find((q) => q.error)?.error ?? null;
    const isLoading = !data && !error && queries.some((q) => q.isLoading);
    const isUpdating = queries.some((q) => q.isUpdating);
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

    // Invalidating refetches every query on screen and resolves once they land.
    const handleRefresh = async () => {
        await Promise.all([
            queryCache.invalidate("trackers"),
            queryCache.invalidate("trackers_with_stats"),
            queryCache.invalidate("analytics"),
            queryCache.invalidate("all_group_events"),
            queryCache.invalidate("all_targets"),
        ]);
    };

    return (
        <PageShell>
            {/* Header & Preset Switcher */}
            <AnalyticsHeader
                range={range}
                onRangeChange={handleRangeChange}
                customFrom={customFrom}
                customTo={customTo}
                onCustomRangeApply={handleCustomRangeApply}
                onRefresh={handleRefresh}
                isUpdating={isUpdating}
            />

            {/* Error Banner */}
            {error && (
                <ErrorBanner
                    message={
                        <>
                            <strong className="font-bold">Error loading analytics: </strong>
                            {error.message || "Failed to load analytics fleet statistics"}
                        </>
                    }
                    actionLabel="Retry"
                    onAction={handleRefresh}
                />
            )}

            {isLoading ? (
                /* Skeleton Loading State */
                <div className="space-y-8 animate-pulse">
                    {/* Fleet Deck Skeleton */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        {Array.from({ length: 8 }).map((_, i) => (
                            <Card key={i} className="h-28 p-4 space-y-3">
                                <div className="h-3 w-20 bg-slate-200 dark:bg-slate-800 rounded" />
                                <div className="h-7 w-28 bg-slate-200 dark:bg-slate-800 rounded" />
                                <div className="h-2.5 w-16 bg-slate-100 dark:bg-slate-800/60 rounded" />
                            </Card>
                        ))}
                    </div>

                    {/* Tab Switcher Skeleton */}
                    <Card className="h-12" />

                    {/* Tab Body Skeleton */}
                    <Card className="h-96 p-6 space-y-4">
                        <div className="h-5 w-48 bg-slate-200 dark:bg-slate-800 rounded" />
                        <div className="h-72 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
                    </Card>
                </div>
            ) : !data ? null /* Failed load: the error banner above says why. */ : trackersWithStats.length === 0 ? (
                <NoticeCard title="No trackers yet">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Add a tracker and its analytics will show up here.</p>
                    <Link to="/trackers/new" className={buttonClass("primary")}>
                        <PlusIcon />
                        Add Tracker
                    </Link>
                </NoticeCard>
            ) : !trackersWithStats.some((t) => t.tracker.is_active) ? (
                <NoticeCard title="No active trackers">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                        Analytics covers active trackers only. Turn one back on to see it here.
                    </p>
                    <Link to="/trackers" className={buttonClass("secondary")}>
                        Go to Trackers
                    </Link>
                </NoticeCard>
            ) : (
                /* Main Analytics Content */
                <div className="space-y-8">
                    {/* 1. Fleet KPI Deck (8 summary cards) */}
                    <WidgetErrorBoundary widgetName="Fleet KPI Deck">
                        <FleetSummaryDeck
                            trackersWithStats={trackersWithStats}
                            trackersWith7dStats={data.stats7d}
                            range={range}
                            sourceBreakdown={data.sources}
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
                                    range={range}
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
        </PageShell>
    );
}
export default Analytics;
