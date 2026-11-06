import type { DataSource, Source, Tracker } from "./tracker";

export type AnalyticsTab = "portfolio" | "comparative" | "efficiency" | "defense" | "trends" | "timeline";

export type TimelineEventType = "join" | "promotion" | "demotion" | "initial" | "milestone";

export interface TimelineEvent {
    id: string;
    trackerId: number;
    // Undefined when the event's tracker isn't loaded, so there's no page to link to.
    trackerSlug?: string;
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
    perks?: Array<{ type: string; title: string; count?: number; one_time?: boolean }>;
    requirements?: Record<string, unknown>;
    color?: string;
    rawEventId?: number;
    isManual?: boolean;
}

export type TimelineCategoryFilter = "all" | "promotions" | "demotions" | "milestones" | "joins";

export type AnalyticsPresetRange = "24h" | "7d" | "1M" | "all" | "custom";

export interface PortfolioShareItem {
    trackerId: number;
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
    trackerId: number;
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

export type EfficiencyCategory =
    | "star_performer"
    | "bonus_harvester"
    | "swarm_mover"
    | "cold_archive"
    | "high_yield"
    | "steady"
    | "untracked";

export interface EfficiencyMetric {
    tracker: Tracker;
    seedsize: number | null;
    seedingCount?: number | null;
    uploadDelta: number | null;
    downloadDelta?: number | null;
    realBufferDelta?: number | null;
    bpDelta: number | null;
    bpBufferDelta?: number | null;
    uploadYieldMBPerGB: number | null; // MB uploaded per GB seeded in period
    bonusBufferYieldMBPerGB?: number | null; // MB bonus buffer earned per GB seeded
    bpYieldPerGBDay: number | null;     // BP earned per GB seeded per day
    effectiveBufferDelta: number | null;
    effectiveYieldMBPerGB: number | null; // MB effective buffer gained per GB seeded
    dailyBufferPerTB?: number | null;     // bytes gained per TB seeded per day
    trafficDailyPerTB?: number | null;    // upload bytes gained per TB seeded per day
    bonusDailyPerTB?: number | null;      // bonus buffer bytes gained per TB seeded per day
    totalDailyPerTB?: number | null;      // total buffer bytes gained per TB seeded per day
    trafficPeriodPerTB?: number | null;   // upload bytes gained per TB seeded over selected period
    bonusPeriodPerTB?: number | null;     // bonus buffer bytes gained per TB seeded over selected period
    totalPeriodPerTB?: number | null;     // total buffer bytes gained per TB seeded over selected period
    efficiencyGrade?: "A+" | "A" | "B" | "C" | "F";
    category: EfficiencyCategory;
    categoryLabel: string;
}

export type RatioRiskTier = "fortified" | "watch" | "critical";

export interface RatioSafetyStatus {
    tracker: Tracker;
    sources: Source[];
    currentRatio: number;
    requiredRatio: number | null;
    isAssumedRatio: boolean;
    ratioMargin: number | null; // currentRatio - requiredRatio
    bufferToDangerBytes: number | null; // upload - (requiredRatio * download)
    emergencyBPReserveBytes?: number | null;
    riskTier: RatioRiskTier;
    riskTierLabel: string;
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
