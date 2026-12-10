import { usePreviousDataDim } from "../hooks/usePreviousDataDim";
import { refreshAll } from "../api/invalidation";
import { queries } from "../api/queries";
import type { QueryRange } from "../types/tracker";
import type { AnalyticsTab } from "../types/analytics";
import { AnalyticsHeader } from "../components/analytics/AnalyticsHeader";
import { FleetSummaryDeck, FleetSummaryDeckSkeleton } from "../components/analytics/FleetSummaryDeck";
import { Skeleton } from "../components/ui/Skeleton";
import { AnalyticsTabs } from "../components/analytics/AnalyticsTabs";
import { PortfolioDistributionTab } from "../components/analytics/PortfolioDistributionTab";
import { ComparativeLeaderboardTab } from "../components/analytics/ComparativeLeaderboardTab";
import { SeedingEfficiencyTab } from "../components/analytics/SeedingEfficiencyTab";
import { RatioDefenseTab } from "../components/analytics/RatioDefenseTab";
import { HistoricalTrendsTab } from "../components/analytics/HistoricalTrendsTab";
import { ProgressionTimelineTab } from "../components/analytics/timeline/ProgressionTimelineTab";
import { FreeleechTab } from "../components/analytics/freeleech/FreeleechTab";
import { useSettings } from "../context/SettingsContext";
import { WidgetErrorBoundary } from "../components/common/WidgetErrorBoundary";
import { analyticsRangeParam, rangeBoundParam, rangeFromSetting } from "../utils/ranges";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useUrlState } from "../hooks/useUrlState";
import { oneOfParam } from "../utils/viewState";
import { ANALYTICS_TAB_PARAMS } from "../components/analytics/tabParams";
import { ErrorBanner } from "../components/ui/ErrorBanner"
import { Card } from "../components/ui/Card";
import { PageShell } from "../components/ui/PageShell";
import { NoticeCard } from "../components/ui/NoticeCard";
import { PlusIcon } from "../components/ui/icons";
import { buttonClass } from "../components/ui/buttonStyles";
import { Link } from "react-router-dom";

const TAB_PARAM = oneOfParam<AnalyticsTab>(["portfolio", "comparative", "efficiency", "defense", "trends", "freeleech", "timeline"]);
// A custom range has no end until one is chosen; null leaves it out.

export function Analytics() {
    const { settings } = useSettings();
    const defaultRange = rangeFromSetting(settings.defaultDashboardRange);

    // The tab, range and custom dates live in the URL. A custom range is
    // ?from=&to= and replaces the preset range.
    const [activeTab, setActiveTab] = useUrlState("tab", TAB_PARAM, "portfolio", { history: "push" });
    const [presetRange, setPresetRange] = useUrlState("range", analyticsRangeParam, defaultRange);
    const [fromParam, setFrom] = useUrlState("from", rangeBoundParam, null);
    const [toParam, setTo] = useUrlState("to", rangeBoundParam, null);
    const customFrom = fromParam ?? undefined;
    const customTo = fromParam ? toParam ?? undefined : undefined;
    const range: QueryRange = customFrom ? "" : presetRange;

    // The stats share their cache entries with the dashboard and the other
    // pages, so arriving from them paints at once.
    const statsQuery = useQuery({
        ...queries.trackers.withStats({ range, from: customFrom, to: customTo }),
        placeholderData: keepPreviousData,
    });
    // The 7-day figures the deck shows beside any range. On the 1w preset this
    // is the same query as above, so it costs nothing extra.
    const stats7dQuery = useQuery(queries.trackers.withStats({ range: "1w" }));
    const sourcesQuery = useQuery({
        ...queries.analytics.sources({ range, from: customFrom, to: customTo }),
        placeholderData: keepPreviousData,
    });

    const all = [statsQuery, stats7dQuery, sourcesQuery];
    const data =
        statsQuery.data && stats7dQuery.data && sourcesQuery.data
            ? { stats: statsQuery.data, stats7d: stats7dQuery.data, sources: sourcesQuery.data }
            : undefined;
    const error = all.find((q) => q.error)?.error ?? null;
    const isLoading = !data && !error && all.some((q) => q.isLoading);
    const isUpdating = all.some((q) => q.isRefetching);
    // A new range keeps the last one's figures up, faded, until it lands.
    const previousDataDim = usePreviousDataDim(statsQuery.isPlaceholderData || sourcesQuery.isPlaceholderData);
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

    // Refetches every query on screen and resolves once they land.
    const handleRefresh = () => refreshAll();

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
                /* Same layout as the content below: placeholder deck, the real
                   tabs (they don't depend on data), and the tab body's frame. */
                <div className="space-y-8">
                    <FleetSummaryDeckSkeleton />
                    <AnalyticsTabs activeTab={activeTab} onTabChange={handleTabChange} />
                    <Card className="h-96 p-6 space-y-4">
                        <Skeleton className="h-5 w-48" />
                        <Skeleton className="h-72 rounded-xl" />
                    </Card>
                </div>
            ) : !data ? null /* Failed load: the error banner above says why. */ : trackersWithStats.length === 0 ? (
                <NoticeCard title="No trackers yet">
                    <p className="text-sm text-fg-muted">Add a tracker and its analytics will show up here.</p>
                    <Link to="/trackers/new" className={buttonClass("primary")}>
                        <PlusIcon />
                        Add Tracker
                    </Link>
                </NoticeCard>
            ) : !trackersWithStats.some((t) => t.tracker.is_active) ? (
                <NoticeCard title="No active trackers">
                    <p className="text-sm text-fg-muted">
                        Analytics covers active trackers only. Turn one back on to see it here.
                    </p>
                    <Link to="/trackers" className={buttonClass("secondary")}>
                        Go to Trackers
                    </Link>
                </NoticeCard>
            ) : (
                /* Main Analytics Content */
                <div className={`space-y-8 ${previousDataDim}`}>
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

                            {activeTab === "freeleech" && <FreeleechTab trackersWithStats={trackersWithStats} />}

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
