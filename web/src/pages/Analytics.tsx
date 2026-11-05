import { useEffect, useState, useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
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

export function Analytics() {
    const { settings } = useSettings();
    const [searchParams, setSearchParams] = useSearchParams();

    // Default range (normalize "1m" from legacy settings to "1M")
    const defaultRange: QueryRange = useMemo(() => {
        const pref = settings.defaultDashboardRange;
        if (pref === "1m") return "1M";
        if (pref === "1d" || pref === "1w") return pref;
        return "1w";
    }, [settings.defaultDashboardRange]);

    const [range, setRange] = useState<QueryRange>(defaultRange);
    const [customFrom, setCustomFrom] = useState<Date | undefined>(undefined);
    const [customTo, setCustomTo] = useState<Date | undefined>(undefined);

    // Active Tab derived directly from URL param (single source of truth for browser history)
    const VALID_TABS: AnalyticsTab[] = [
        "portfolio",
        "comparative",
        "efficiency",
        "defense",
        "trends",
        "timeline",
    ];
    const tabParam = searchParams.get("tab") as AnalyticsTab | null;
    const activeTab: AnalyticsTab =
        tabParam && VALID_TABS.includes(tabParam) ? tabParam : "portfolio";

    const statsCacheKey = trackersWithStatsKey({ range: defaultRange });
    const [trackersWithStats, setTrackersWithStats] = useState<TrackerWithStats[]>(() => {
        return queryCache.get<TrackerWithStats[]>(statsCacheKey) || [];
    });
    const [trackersWith7dStats, setTrackersWith7dStats] = useState<TrackerWithStats[]>(() => {
        return queryCache.get<TrackerWithStats[]>(trackersWithStatsKey({ range: "1w" })) || [];
    });
    const [sourceBreakdown, setSourceBreakdown] = useState<SourceBreakdown | null>(() => {
        return queryCache.get<SourceBreakdown>("analytics:sync_counts::") || null;
    });
    const [isLoading, setIsLoading] = useState<boolean>(() => {
        return !queryCache.has(statsCacheKey);
    });
    const [isUpdating, setIsUpdating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

    const handleTabChange = (tab: AnalyticsTab) => {
        setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            if (tab === "portfolio") {
                next.delete("tab");
            } else {
                next.set("tab", tab);
            }
            return next;
        });
    };

    const executeFetchAnalytics = useCallback(
        async (
            targetRange: QueryRange,
            targetFrom?: Date,
            targetTo?: Date,
            forceRefresh: boolean = false
        ) => {
            try {
                let fromDate = targetFrom;
                const toDate = targetTo;

                if (!fromDate && targetRange) {
                    const now = new Date();
                    if (targetRange === "1d" || targetRange === "24h") {
                        fromDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
                    } else if (targetRange === "1w" || targetRange === "7d") {
                        fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                    } else if (targetRange === "1M" || targetRange === "30d" || targetRange === "1m") {
                        fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                    }
                    // For "all", fromDate stays undefined so all historical points are counted
                }

                const promises: [
                    Promise<TrackerWithStats[]>,
                    Promise<SourceBreakdown>,
                    Promise<TrackerWithStats[]> | null
                ] = [
                    getTrackersWithStats({
                        range: targetRange,
                        from: targetFrom,
                        to: targetTo,
                        forceRefresh,
                    }),
                    fetchSourceDataPointCounts(fromDate, toDate, forceRefresh),
                    targetRange === "all" ? getTrackersWithStats({ range: "7d", forceRefresh }) : null,
                ];

                const [data, sourceCounts, sevenDayData] = await Promise.all(promises);

                setTrackersWithStats(data);
                setSourceBreakdown(sourceCounts);
                if (sevenDayData) {
                    setTrackersWith7dStats(sevenDayData);
                } else if (targetRange === "7d" || targetRange === "1w") {
                    setTrackersWith7dStats(data);
                }
                setLastUpdated(new Date());
                setError(null);
            } catch (err: unknown) {
                console.error("Failed to load analytics trackers", err);
                const msg = err instanceof Error ? err.message : "Failed to load analytics fleet statistics";
                setError(msg);
            } finally {
                setIsLoading(false);
                setIsUpdating(false);
            }
        },
        []
    );

    // Initial load
    useEffect(() => {
        let ignore = false;
        let fromDate: Date | undefined;
        const now = new Date();
        if (defaultRange === "1d") {
            fromDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        } else if (defaultRange === "1w") {
            fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        } else if (defaultRange === "1M") {
            fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        }

        Promise.all([
            getTrackersWithStats({ range: defaultRange }),
            fetchSourceDataPointCounts(fromDate, undefined),
        ])
            .then(([data, sourceCounts]) => {
                if (!ignore) {
                    setTrackersWithStats(data);
                    setSourceBreakdown(sourceCounts);
                    if (defaultRange === "1w") {
                        setTrackersWith7dStats(data);
                    }
                    setLastUpdated(new Date());
                    setIsLoading(false);
                    setIsUpdating(false);
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load analytics trackers", err);
                    setError(err instanceof Error ? err.message : "Failed to load analytics fleet statistics");
                    setIsLoading(false);
                    setIsUpdating(false);
                }
            });

        return () => {
            ignore = true;
        };
    }, [defaultRange]);

    // Handle preset range click
    const handleRangeChange = async (newRange: QueryRange) => {
        setRange(newRange);
        setCustomFrom(undefined);
        setCustomTo(undefined);
        const hasCached = queryCache.has(trackersWithStatsKey({ range: newRange }));
        if (hasCached) {
            setIsUpdating(true);
        } else {
            setIsLoading(true);
        }
        await executeFetchAnalytics(newRange, undefined, undefined, false);
    };

    // Handle custom date range apply
    const handleCustomRangeApply = async (from: Date, to: Date) => {
        setRange("");
        setCustomFrom(from);
        setCustomTo(to);
        setIsLoading(true);
        await executeFetchAnalytics("", from, to, false);
    };

    const handleRefresh = async () => {
        setIsUpdating(true);
        queryCache.invalidate("trackers");
        queryCache.invalidate("trackers_with_stats");
        queryCache.invalidate("analytics");
        await executeFetchAnalytics(range, customFrom, customTo, true);
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Header & Preset Switcher */}
            <AnalyticsHeader
                range={range}
                onRangeChange={handleRangeChange}
                customFrom={customFrom}
                customTo={customTo}
                onCustomRangeApply={handleCustomRangeApply}
                onRefresh={handleRefresh}
                isUpdating={isUpdating}
                lastUpdated={lastUpdated}
            />

            {/* Error Banner */}
            {error && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-800 dark:text-rose-200 text-sm flex items-center justify-between">
                    <div>
                        <strong className="font-bold">Error loading analytics: </strong>
                        <span>{error}</span>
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
                            trackersWith7dStats={trackersWith7dStats}
                            range={range}
                            sourceBreakdown={sourceBreakdown}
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
