import type { DataSource, Source, Tracker, Unlock } from "./tracker";

export type AnalyticsTab = "portfolio" | "comparative" | "efficiency" | "defense" | "trends" | "freeleech" | "timeline";

export type TimelineEventType = "join" | "promotion" | "demotion" | "initial" | "milestone";

export interface TimelineEvent {
    id: string;
    trackerSlug: string;
    // Undefined when the event's tracker isn't loaded, so there's no page to link to.
    linkSlug?: string;
    trackerName: string;
    trackerAbbr: string;
    type: TimelineEventType;
    timestamp: Date;
    title: string;
    subtitle?: string;
    description?: string;
    fromGroup?: string | null;
    toGroup?: string;
    tier?: number;
    // Perks gained by a promotion or milestone, or lost by a demotion, compared with the previous group.
    perks?: Unlock[];
    // The tracker's definition name, so Invite Forums can link to Pathways.
    definitionName?: string;
    requirements?: Record<string, unknown>;
    color?: string;
    rawEventId?: number;
    isManual?: boolean;
}

export type TimelineCategoryFilter = "all" | "promotions" | "demotions" | "milestones" | "joins";

export type AnalyticsPresetRange = "24h" | "7d" | "1M" | "all" | "custom";

export interface PortfolioShareItem {
    name: string;
    abbr: string;
    slug: string;
    value: number;
    percentage: number;
    formattedValue: string;
    color: string;
    sublabel?: string;
}

// An active tracker with no value for the chosen share metric.
export interface PortfolioUnreportedTracker {
    name: string;
    abbr: string;
    slug: string;
}

export type ShareMetric =
    | "upload"
    | "download"
    | "bonus_points"
    | "bonus_points_buffer"
    | "seedsize"
    | "seedsize_delta"
    | "seeding"
    | "seeding_delta";

export type RatioRiskTier = "critical" | "watch" | "good";

export interface RatioSafetyStatus {
    tracker: Tracker;
    sources: Source[];
    currentRatio: number;
    // False before anything is downloaded, when there's no ratio to fall below.
    hasDownload: boolean;
    // From the definition, 1.0 when it isn't set.
    bufferRatio: number;
    // As the tracker reports it; null when it doesn't.
    requiredRatio: number | null;
    // upload / bufferRatio - download.
    bufferBytes: number | null;
    // upload / requiredRatio - download; null without a required ratio above 0.
    requiredHeadroomBytes: number | null;
    // Upload the bonus points can buy now, within the store's limits.
    bonusReserveBytes: number | null;
    riskTier: RatioRiskTier;
    daysSinceLastSync: number;
    isStale: boolean;
}

export interface HeadToHeadMetricWinner {
    key: string;
    label: string;
    valA: number | null;
    valB: number | null;
    textA: string;
    textB: string;
    winner: "A" | "B" | "tie" | "none";
}

export interface SourceShare {
    source: DataSource;
    count: number;
    percentage: number;
}

// Data points stored per source, in DATA_SOURCES order.
export interface SourceBreakdown {
    total: number;
    sources: SourceShare[];
}
