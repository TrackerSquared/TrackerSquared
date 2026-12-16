import { usePreviousDataDim } from "../hooks/usePreviousDataDim"
import { refreshAll } from "../api/invalidation"
import { useState, useMemo, useEffect, useRef } from "react"
import { useParams, useSearchParams, useNavigate } from "react-router-dom"
import {
    bytesToString,
    formatDeltaBytes,
    formatDeltaNumber,
    formatDeltaRatio,
    formatRatio,
    formatDate,
    formatDuration,
    formatDetailedDuration,
    formatDeltaDuration,
} from "../utils/format"
import { useTracker } from "../hooks/useTracker"
import { useTrackerData } from "../hooks/useTrackerData"
import { CountBadge } from "../components/ui/SectionCard"
import { StatSectionHeading } from "../components/tracker/StatSectionHeading"
import { MetricCard, MetricChip } from "../components/tracker/MetricCard"
import { metricColor } from "../utils/metricColors"
import { balancedRowSizes } from "../components/tracker/metricRows"

import { TrackerHistoryChart } from "../components/charts/TrackerHistoryChart"
import { HeroDelta, HeroStat } from "../components/tracker/HeroStat"
import type { ChartSelection } from "../components/tracker/selectable"
import {
    HISTORY_CHART_DEFAULTS,
    HISTORY_METRICS,
    parseHistoryChartPrefs,
    toggleMetric,
    type HistoryMetricKey,
} from "../components/tracker/historyMetrics"
import { MetricToggle } from "../components/dashboard/MetricToggle"
import { RangePills } from "../components/common/RangePills"
import { ErrorBanner } from "../components/ui/ErrorBanner"
import { TRACKER_RANGE_PRESETS, rangeBoundParam, trackerRangeParam, rangeFromSetting } from "../utils/ranges"
import { CustomRangePill } from "../components/common/CustomRangePill"
import { isCustomRange, type TrackerWindow } from "../utils/trackerChart"
import { TrackerEditDrawer } from "../ui/TrackerEditDrawer"
import { isTrackerEditTab, type TrackerEditTab } from "../ui/tracker-settings/editTabs"
import { UserscriptDrawer } from "../ui/UserscriptDrawer"
import { useUserscriptInstall } from "../hooks/useUserscriptInstall"
import { useUserscripts } from "../hooks/useUserscripts"
import { TrackerActionsSection } from "../ui/TrackerActionsSection"
import { TrackerProwlarrSection } from "../ui/prowlarr/TrackerProwlarrSection"
import { TrackerQuiSection } from "../ui/qui/TrackerQuiSection"
import { useIntegrations } from "../hooks/useIntegrations"
import { useTrackerQui } from "../hooks/useTrackerQui"
import { TrackerAutomationsSection } from "../ui/automations/TrackerAutomationsSection"
import { TrackerEventsSection } from "../ui/tracker-events/TrackerEventsSection"
import { TrackerFreeleechLine } from "../ui/tracker-events/TrackerFreeleechLine"
import { useTrackerEvents } from "../hooks/useTrackerEvents"
import { trackerEventElementId } from "../ui/tracker-events/trackerEventsUi"
import type { TrackerEvent } from "../types/trackerEvents"
import { freeleechBands } from "../utils/trackerEvents"
import { FreeleechIcon } from "../components/tracker/ProgressionIcons"
import { isMetricSupportedByTracker } from "../utils/metricRegistry"
import { useSettings } from "../context/SettingsContext"
import { BonusPointsSection } from "../components/tracker/BonusPointsSection"
import { UserGroupProgressionSection } from "../components/tracker/UserGroupProgressionSection"
import { calculateEffectiveBuffer } from "../utils/bonusConversion"
import { bufferOf, bufferRatioOf } from "../utils/buffer"
import type { DataPointSource, Stats, TrackerStats } from "../types/tracker"
import { useQueryClient } from "@tanstack/react-query"
import { useMediaQuery } from "../hooks/useMediaQuery"
import { cachedTrackerBySlug, type CachedTracker } from "../api/trackerCache"
import { prefetchTrackerSections } from "../api/queries"
import { isNotFoundError } from "../api/client"
import { NotTrackingPage } from "../components/tracker/NotTrackingPage"
import { useSourceSync } from "../hooks/useSourceSync"
import { TrackerProfileHeader } from "../components/tracker/TrackerProfileHeader"
import { isDataSource } from "../utils/sources"
import { RefreshButton } from "../components/common/RefreshButton"
import { CheckIcon, ClockIcon, PencilIcon, RefreshIcon, SyncIcon, WarningIcon } from "../components/ui/icons"
import { useUrlState } from "../hooks/useUrlState"
import { useBack, usePageTitle } from "../hooks/useBack"
import { BackLink } from "../components/common/BackLink"
import { useStoredState } from "../hooks/useStoredState"
import { storageKey } from "../utils/viewState"
import { Button, IconButton } from "../components/ui/Button"
import { buttonClass } from "../components/ui/buttonStyles"
import { Alert } from "../components/ui/Alert"
import { Card } from "../components/ui/Card"
import { PageShell } from "../components/ui/PageShell"
import { Skeleton } from "../components/ui/Skeleton"

// Heading icons for the stats sections, sized by StatSectionHeading.
function PerformanceIcon() {
    return (
        <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" />
        </svg>
    )
}
function AdditionalMetricsIcon() {
    return (
        <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6ZM13.5 15.75a2.25 2.25 0 0 1 2.25-2.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-2.25A2.25 2.25 0 0 1 13.5 18v-2.25Z" />
        </svg>
    )
}

// Icons for the additional metric cards, sized by MetricCard.
const ICON_DB = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" /></svg>
const ICON_STAR = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" /></svg>
const ICON_GLOBE = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418" /></svg>
const ICON_UPLOAD = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.5v-2.25m-9-13.5v12m0-12 4.5 4.5M12 3 7.5 7.5" /></svg>
const ICON_DOWNLOAD = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.5v-2.25M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" /></svg>
const ICON_TICKET = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z" /></svg>
const ICON_SCALE = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0 0 12 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 0 1-2.031.352 5.988 5.988 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971Zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 0 1-2.031.352 5.989 5.989 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971Z" /></svg>
const ICON_ARROW_UP = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" /></svg>
const ICON_ARROW_DOWN = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" /></svg>
const ICON_SPARKLES = <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" /></svg>


// Which lines the history chart shows and how it scales them: a view
// preference, remembered in this browser and shared by every tracker.
const HISTORY_CHART_KEY = storageKey("tracker", "history_chart")
const ZOOM_OPTIONS = [
    { value: "fit", label: "Fit", title: "Fit each axis to its data" },
    { value: "zero", label: "Zero", title: "Start each axis at zero" },
] as const

function HistoryIcon() {
    return (
        <svg fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
        </svg>
    )
}

// The range pills' presets, marking the one the settings default to.
function trackerRangePresets(defaultRange: Parameters<typeof rangeFromSetting>[0]) {
    const def = rangeFromSetting(defaultRange)
    return TRACKER_RANGE_PRESETS.map((p) => (p.value === def ? { ...p, title: `${p.title} (default)` } : p))
}

// What the page covers, kept in the URL: a preset ?range=, or a custom
// ?from=&to= that replaces it (no ?to= runs up to now). The page and its
// skeleton both read it, so the pills work before the tracker arrives.
function useTrackerWindow() {
    const { settings } = useSettings()
    const defaultRange = rangeFromSetting(settings.defaultDashboardRange || "1w")
    const [range, setRange] = useUrlState("range", trackerRangeParam, defaultRange)
    const [from, setFrom] = useUrlState("from", rangeBoundParam, null)
    const [to, setTo] = useUrlState("to", rangeBoundParam, null)
    const rangePresets = useMemo(() => trackerRangePresets(settings.defaultDashboardRange || "1w"), [settings.defaultDashboardRange])
    const custom = from ? { from, to } : null
    const pills = (
        <RangePills
            presets={rangePresets}
            value={custom ? null : range}
            onChange={(preset) => setRange(preset, { clear: ["from", "to"] })}
            trailing={
                <CustomRangePill
                    value={custom}
                    onApply={(next) => {
                        setFrom(next.from, { clear: ["range"] })
                        setTo(next.to)
                    }}
                />
            }
        />
    )
    const trackerWindow: TrackerWindow = custom ?? range
    return { trackerWindow, defaultRange, pills }
}

// What Bonus Points and Progression read from a set of stats. They describe
// what can be done now, so a range that ends in the past gives them the
// latest stats instead of the range's.
function liveSectionFigures(stats: TrackerStats, bufferRatio: number) {
    const { upload, download, bonus_points, seedsize, average_seedtime, uploads } = stats.current
    const prevBonus = stats.previous.bonus_points
    return {
        stats,
        currentUpload: upload,
        currentDownload: download,
        currentBufferBytes: bufferOf(upload, download, bufferRatio),
        currentRatio: formatRatio(upload, download).ratio,
        currentSeedsize: seedsize,
        currentAvgSeedtime: average_seedtime,
        currentBonus: bonus_points,
        currentUploads: uploads,
        prevBonus,
        bonusDelta: formatDeltaNumber(
            stats.delta.bonus_points ?? (bonus_points != null && prevBonus != null ? bonus_points - prevBonus : null)
        ),
    }
}

type ChartPrefs = typeof HISTORY_CHART_DEFAULTS

// The History section's heading: chart preferences only, nothing from the
// tracker's data, so it shows while the page loads too.
function HistoryHeading({ chartPrefs, setChartPrefs, canClear, hasFreeleech = false }: {
    chartPrefs: ChartPrefs
    setChartPrefs: (update: (prev: ChartPrefs) => ChartPrefs) => void
    canClear: boolean
    // Whether freeleech ran in the chart's range, so shading it means anything.
    hasFreeleech?: boolean
}) {
    return (
        <StatSectionHeading
            title="History"
            icon={<HistoryIcon />}
            tone="neutral"
            note="Click a metric to add or remove its line"
            trailing={
                <>
                    {canClear && (
                        <button
                            type="button"
                            onClick={() => setChartPrefs((prev) => ({ ...prev, metrics: [] }))}
                            className="text-2xs font-semibold text-fg-subtle hover:text-fg-secondary cursor-pointer"
                        >
                            Clear
                        </button>
                    )}
                    {hasFreeleech && (
                        <button
                            type="button"
                            title={chartPrefs.freeleech ? "Freeleech shaded: click to hide" : "Freeleech hidden: click to shade the times it ran"}
                            aria-label="Shade freeleech on the chart"
                            aria-pressed={chartPrefs.freeleech}
                            onClick={() => setChartPrefs((prev) => ({ ...prev, freeleech: !prev.freeleech }))}
                            className={`p-0.5 rounded transition-colors cursor-pointer ${
                                chartPrefs.freeleech ? "text-success-fg hover:text-success-strong" : "text-fg-subtle hover:text-fg-secondary"
                            }`}
                        >
                            <FreeleechIcon className="w-3.5 h-3.5" strokeWidth={2} fill={chartPrefs.freeleech ? "currentColor" : "none"} aria-hidden />
                        </button>
                    )}
                    <MetricToggle
                        options={ZOOM_OPTIONS}
                        value={chartPrefs.zoomed ? "fit" : "zero"}
                        onChange={(v) => setChartPrefs((prev) => ({ ...prev, zoomed: v === "fit" }))}
                    />
                </>
            }
        />
    )
}

// What fills the chart card when there's no chart to draw.
function ChartPlaceholder({ children, loading = false }: { children: React.ReactNode; loading?: boolean }) {
    return (
        <div
            className={`w-full h-[300px] rounded-xl bg-well flex flex-col items-center justify-center text-center p-6 border border-dashed border-line gap-3 ${loading ? "animate-skeleton" : ""}`}
        >
            {loading && <div className="w-8 h-8 rounded-full border-2 border-line-emphasis border-t-accent animate-spin" />}
            <p className="text-xs font-medium text-fg-muted max-w-sm">{children}</p>
        </div>
    )
}

const EMPTY_STATS: Stats = { upload: null, download: null, bonus_points: null, seeding: null }

function emptyTrackerStats(): TrackerStats {
    const epoch = new Date(0)
    return {
        start: epoch,
        end: epoch,
        current: EMPTY_STATS,
        previous: EMPTY_STATS,
        delta: EMPTY_STATS,
    }
}

function formatCustomMetricValue(
    val: unknown,
    type?: string,
    unitSystem?: "binary" | "decimal"
): string {
    if (val == null || val === "") {
        return "—"
    }

    const normalizedType = type?.toLowerCase()

    if (normalizedType === "bytes" || normalizedType === "formatted_bytes") {
        const num = Number(val)
        if (!isNaN(num)) {
            return bytesToString(num, unitSystem)
        }
    }

    if (normalizedType === "duration") {
        const num = Number(val)
        if (!isNaN(num)) {
            return formatDuration(num)
        }
    }

    if (normalizedType === "boolean") {
        const isTrue = val === true || val === "true" || val === 1 || val === "1"
        return isTrue ? "Yes" : "No"
    }

    if (normalizedType === "float") {
        const num = Number(val)
        if (!isNaN(num)) {
            return num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
        }
    }

    if (normalizedType === "int") {
        const num = Number(val)
        if (!isNaN(num)) {
            return num.toLocaleString()
        }
    }

    if (typeof val === "number") {
        return val.toLocaleString()
    }

    if (typeof val === "boolean") {
        return val ? "Yes" : "No"
    }

    return String(val)
}

function formatMetricTitle(key: string): string {
    return key
        .replace(/[_-]+/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/\b\w/g, (c) => c.toUpperCase())
}

// /trackers/:slug. The slug is the tracker's identifier, so the page asks for
// it directly. When the dashboard or tracker list has had this tracker
// already, the skeleton is drawn from that while the page's own request runs.
export function TrackerDetail() {
    const { slug = "" } = useParams<{ slug: string }>()
    return <TrackerDetailView slug={slug} />
}

// The most additional metric cards one row holds at the current screen width.
function useMetricsPerRow(): number {
    const sm = useMediaQuery("(min-width: 640px)")
    const md = useMediaQuery("(min-width: 768px)")
    const lg = useMediaQuery("(min-width: 1024px)")
    const xl = useMediaQuery("(min-width: 1280px)")
    return xl ? 5 : lg ? 4 : md ? 3 : sm ? 2 : 1
}

function TrackerDetailView({ slug }: { slug: string }) {
    const queryClient = useQueryClient()
    const { settings } = useSettings()
    const metricsPerRow = useMetricsPerRow()
    const navigate = useNavigate()
    const back = useBack()
    const [searchParams, setSearchParams] = useSearchParams()
    const { trackerWindow, defaultRange, pills: rangePills } = useTrackerWindow()
    const activeTab = searchParams.get("tab")
    const progressionSectionRef = useRef<HTMLDivElement>(null)

    const { tracker, stats: loadedStats, customMetrics, sources, isLoading, isShowingPreviousRange, error, refetch } = useTracker(slug, trackerWindow)
    const integrations = useIntegrations()
    const { quiTracker } = useTrackerQui(slug)
    const quiLeftover = Boolean(quiTracker?.group_name) || sources.some((s) => s.source === "qui")
    // Names the page after the tracker, for Back links on pages opened from here.
    usePageTitle(tracker?.name)
    // A tracker with no data points yet has no stats. Reading from an all-null
    // stats object keeps every metric showing "—" without null checks everywhere.
    const hasData = loadedStats !== null
    const stats = loadedStats ?? emptyTrackerStats()

    // A range that ends in the past shows the figures as they were then.
    // Bonus Points and Progression stay on today's figures, from the default
    // range. Otherwise this is the same query as above.
    const endsInPast = isCustomRange(trackerWindow) && trackerWindow.to != null
    const live = useTracker(slug, endsInPast ? defaultRange : trackerWindow)
    const liveStats = live.stats ?? emptyTrackerStats()

    // The sections below mount once the tracker has loaded; start their
    // requests now, alongside the tracker's own.
    useEffect(() => prefetchTrackerSections(queryClient, slug), [queryClient, slug])

    useEffect(() => {
        if (activeTab === "progression" && !isLoading && tracker) {
            // Small timeout to allow the drawer / layout expansion to take effect
            const timer = setTimeout(() => {
                progressionSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "center",
                })
            }, 100)
            return () => clearTimeout(timer)
        }
    }, [activeTab, isLoading, tracker])

    const [chartPrefs, setChartPrefs] = useStoredState(HISTORY_CHART_KEY, HISTORY_CHART_DEFAULTS, parseHistoryChartPrefs)
    // Clicking a metric card adds its line to the chart, or takes it off.
    const chartToggle = (key: HistoryMetricKey): ChartSelection => ({
        selected: chartPrefs.metrics.includes(key),
        onToggle: () => setChartPrefs((prev) => ({ ...prev, metrics: toggleMetric(prev.metrics, key) })),
    })

    // Freeleech events for the header. An entry there scrolls to its event in
    // the Freeleech section and highlights it for a moment.
    const freeleech = useTrackerEvents(slug)
    const [highlightedEventId, setHighlightedEventId] = useState<number | null>(null)
    const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
    useEffect(() => () => {
        if (highlightTimer.current) clearTimeout(highlightTimer.current)
    }, [])
    const showEvent = (event: TrackerEvent) => {
        document.getElementById(trackerEventElementId(event.id))?.scrollIntoView({ behavior: "smooth", block: "center" })
        setHighlightedEventId(event.id)
        if (highlightTimer.current) clearTimeout(highlightTimer.current)
        highlightTimer.current = setTimeout(() => setHighlightedEventId(null), 2000)
    }

    // Edit drawer. ?edit=<tab> opens it, e.g. from a dashboard warning link.
    const [editTab, setEditTab] = useState<TrackerEditTab | null>(() => {
        const tab = searchParams.get("edit")
        return isTrackerEditTab(tab) ? tab : null
    })
    const closeEdit = () => {
        setEditTab(null)
        if (searchParams.has("edit")) {
            setSearchParams((prev) => {
                const next = new URLSearchParams(prev)
                next.delete("edit")
                return next
            }, { replace: true })
        }
    }
    const userscript = useUserscriptInstall()

    const { hasUserscript } = useUserscripts()

    const handleOpenUserscript = () => {
        if (tracker) userscript.install(tracker.slug, tracker.name)
    }

    const {
        data: chartData,
        isLoading: isChartLoading,
        isShowingPreviousRange: isChartShowingPreviousRange,
        error: chartError,
        refetch: refetchChart,
    } = useTrackerData(slug, trackerWindow)
    // A new range keeps the last one's figures and chart up, faded, until it lands.
    const statsDim = usePreviousDataDim(isShowingPreviousRange)
    const liveDim = usePreviousDataDim(live.isShowingPreviousRange)
    const chartDim = usePreviousDataDim(isChartShowingPreviousRange)

    const [isRefreshingAll, setIsRefreshingAll] = useState(false)

    const handleRefresh = async () => {
        setIsRefreshingAll(true)
        try {
            // Refetches everything on screen, and resolves once it has landed.
            await refreshAll()
        } finally {
            setIsRefreshingAll(false)
        }
    }

    // Syncing reloads everything on the page once it finishes.
    const { canSync, isSyncing: isSyncingSources, feedback: sourceSyncFeedback, sync: syncSources } =
        useSourceSync(slug, sources, () => void handleRefresh())

    const handlePointClick = (point: { timestamp: Date; source?: DataPointSource }) => {
        // Downsampled chart points are "aggregated", which the datapoints page
        // can't look up directly, so only real sources are passed along.
        const pointSource = isDataSource(point.source) ? `&point_source=${point.source}` : ""
        navigate(`/datapoints?tracker=${slug}&timestamp=${encodeURIComponent(point.timestamp.toISOString())}${pointSource}`)
    }

    if (isNotFoundError(error)) {
        return <NotTrackingPage slug={slug} />
    }

    // Nothing for this range yet. The cache usually knows the tracker itself
    // (from the list, another range, or an earlier visit), so its header is
    // drawn for real and only the figures wait.
    if (isLoading && !tracker) {
        return (
            <TrackerDetailSkeleton cached={cachedTrackerBySlug(queryClient, slug)} />
        )
    }

    // Dedicated Error State
    if (error && !tracker) {
        return (
            <TrackerLoadError message={error.message} onRetry={() => refetch()} />
        )
    }

    // 404 / Not Found State
    if (!tracker) {
        return (
            <PageShell>
                <Card className="p-8 sm:p-10 text-center max-w-lg mx-auto">
                    <div className="w-14 h-14 rounded-2xl bg-muted border border-line-strong text-fg-muted flex items-center justify-center mx-auto mb-5 text-xl font-bold">
                        ?
                    </div>
                    <h2 className="text-xl font-bold text-fg mb-2">Tracker Not Found</h2>
                    <p className="text-sm text-fg-muted mb-6 leading-relaxed">
                        The requested tracker could not be found or has been removed.
                    </p>
                    <BackLink className={buttonClass("primary")}>
                        {(label) => `Back to ${label}`}
                    </BackLink>
                </Card>
            </PageShell>
        )
    }

    // Metrics Calculations

    // Resolved Traffic Values
    const currentUpload = stats.current.upload
    const prevUpload = stats.previous.upload
    const currentDownload = stats.current.download
    const prevDownload = stats.previous.download

    // Current Buffer & Delta, at the site's buffer ratio
    const bufferRatio = bufferRatioOf(tracker.definition)
    const liveFigures = liveSectionFigures(liveStats, bufferRatio)
    const currentBufferBytes = bufferOf(currentUpload, currentDownload, bufferRatio)
    const prevBufferBytes = bufferOf(prevUpload, prevDownload, bufferRatio)
    const deltaBufferBytes = (currentBufferBytes != null && prevBufferBytes != null) ? currentBufferBytes - prevBufferBytes : null

    const formatBuffer = (bytes: number | null | undefined) => {
        if (bytes == null || !Number.isFinite(bytes)) return "—"
        if (bytes === 0) return "0 B"
        return bytes > 0 ? `+${bytesToString(bytes, settings.unitSystem)}` : `-${bytesToString(Math.abs(bytes), settings.unitSystem)}`
    }

    // Current & Previous Ratios
    const { ratio: currentRatioNum, text: currentRatioStr } = formatRatio(currentUpload, currentDownload)
    const { ratio: prevRatioNum, text: prevRatioStr } = formatRatio(prevUpload, prevDownload)

    const deltaRatio = Number.isFinite(currentRatioNum) && Number.isFinite(prevRatioNum)
        ? currentRatioNum - prevRatioNum
        : null

    // Formatted Deltas
    const uploadDelta = formatDeltaBytes(stats.delta.upload, settings.unitSystem)
    const downloadDelta = formatDeltaBytes(stats.delta.download, settings.unitSystem)

    // Current & previous values come only from the server's stats for the overview
    // range. Missing values show "—" rather than being filled from the chart's
    // data points.
    const currentBonus = stats.current.bonus_points
    const prevBonus = stats.previous.bonus_points
    const rawBonusDelta = stats.delta.bonus_points ?? (currentBonus != null && prevBonus != null ? currentBonus - prevBonus : null)
    const bonusDelta = formatDeltaNumber(rawBonusDelta)

    // Bonus Conversion & Effective Buffer
    const uploadConversion = tracker.definition?.bonus_conversion?.upload
    const effectiveBuffer = calculateEffectiveBuffer(currentBufferBytes, currentBonus, uploadConversion, bufferRatio)
    const prevEffectiveBuffer = calculateEffectiveBuffer(prevBufferBytes, prevBonus, uploadConversion, bufferRatio)
    const deltaEffectiveBuffer = (effectiveBuffer != null && prevEffectiveBuffer != null)
        ? effectiveBuffer - prevEffectiveBuffer
        : null

    const displayBufferBytes = settings.combineBonusAndBuffer && effectiveBuffer != null
        ? effectiveBuffer
        : currentBufferBytes
    const displayPrevBufferBytes = settings.combineBonusAndBuffer && prevEffectiveBuffer != null
        ? prevEffectiveBuffer
        : prevBufferBytes
    const displayBufferDeltaBytes = settings.combineBonusAndBuffer && deltaEffectiveBuffer != null
        ? deltaEffectiveBuffer
        : deltaBufferBytes

    const bufferDelta = formatDeltaBytes(displayBufferDeltaBytes, settings.unitSystem)

    const currentSeeding = stats.current.seeding
    const prevSeeding = stats.previous.seeding
    const rawSeedingDelta = stats.delta.seeding ?? (currentSeeding != null && prevSeeding != null ? currentSeeding - prevSeeding : null)
    const seedingDelta = formatDeltaNumber(rawSeedingDelta)

    const currentSeedsize = stats.current.seedsize
    const prevSeedsize = stats.previous.seedsize
    const rawSeedsizeDelta = stats.delta.seedsize ?? (currentSeedsize != null && prevSeedsize != null ? currentSeedsize - prevSeedsize : null)
    const seedsizeDelta = formatDeltaBytes(rawSeedsizeDelta, settings.unitSystem)

    const currentUploads = stats.current.uploads
    const prevUploads = stats.previous.uploads
    const rawUploadsDelta = stats.delta.uploads ?? (currentUploads != null && prevUploads != null ? currentUploads - prevUploads : null)
    const uploadsDelta = formatDeltaNumber(rawUploadsDelta)

    const currentSnatched = stats.current.snatched
    const prevSnatched = stats.previous.snatched
    const rawSnatchedDelta = stats.delta.snatched ?? (currentSnatched != null && prevSnatched != null ? currentSnatched - prevSnatched : null)
    const snatchedDelta = formatDeltaNumber(rawSnatchedDelta)

    const currentTokens = stats.current.tokens
    const prevTokens = stats.previous.tokens
    const rawTokensDelta = stats.delta.tokens ?? (currentTokens != null && prevTokens != null ? currentTokens - prevTokens : null)
    const tokensDelta = formatDeltaNumber(rawTokensDelta)

    const currentRequiredRatio = stats.current.required_ratio
    const prevRequiredRatio = stats.previous.required_ratio
    const rawRequiredRatioDelta = stats.delta.required_ratio ?? (currentRequiredRatio != null && prevRequiredRatio != null ? currentRequiredRatio - prevRequiredRatio : null)
    const requiredRatioDelta = formatDeltaRatio(rawRequiredRatioDelta)

    const currentAvgSeedtime = stats.current.average_seedtime
    const prevAvgSeedtime = stats.previous.average_seedtime
    const rawAvgSeedtimeDelta = stats.delta.average_seedtime ?? (currentAvgSeedtime != null && prevAvgSeedtime != null ? currentAvgSeedtime - prevAvgSeedtime : null)
    const avgSeedtimeDelta = formatDeltaDuration(rawAvgSeedtimeDelta)

    const hasBonus = isMetricSupportedByTracker(tracker, "bonus_points") || currentBonus != null
    const hasSeeding = isMetricSupportedByTracker(tracker, "seeding") || currentSeeding != null
    const hasSeedsize = isMetricSupportedByTracker(tracker, "seedsize") || currentSeedsize != null
    const hasUploads = isMetricSupportedByTracker(tracker, "uploads") || currentUploads != null
    const hasSnatched = isMetricSupportedByTracker(tracker, "snatched") || currentSnatched != null
    const hasTokens = isMetricSupportedByTracker(tracker, "tokens") || currentTokens != null
    const hasRequiredRatio = isMetricSupportedByTracker(tracker, "required_ratio") || currentRequiredRatio != null
    const hasAvgSeedtime = isMetricSupportedByTracker(tracker, "average_seedtime") || currentAvgSeedtime != null

    const hasBonusConversion = Boolean(
        tracker.definition?.bonus_conversion?.upload ||
        tracker.definition?.bonus_conversion?.tokens
    )
    const showBonusInSecondary = hasBonus && !hasBonusConversion

    const fmtCount = (n: number | null | undefined, unit?: string) => (n != null ? `${n.toLocaleString()}${unit ? ` ${unit}` : ""}` : "—")
    const secondaryCards: { id: string; node: React.ReactNode }[] = []
    const addCard = (id: string, card: React.ComponentProps<typeof MetricCard>) =>
        secondaryCards.push({ id, node: <MetricCard key={id} {...card} /> })

    if (hasBonusConversion && settings.combineBonusAndBuffer && currentBufferBytes != null) {
        addCard("raw-buffer", {
            chart: chartToggle("raw_buffer"),
            label: "Raw Buffer",
            icon: ICON_DB,
            color: metricColor("raw_buffer"),
            value: formatBuffer(currentBufferBytes),
            prev: formatBuffer(prevBufferBytes),
            delta: formatDeltaBytes(deltaBufferBytes, settings.unitSystem),
        })
    }
    if (showBonusInSecondary) {
        addCard("bonus", {
            chart: chartToggle("bonus_points"), label: "Bonus Points", icon: ICON_STAR, color: metricColor("bonus_points"), value: fmtCount(currentBonus), prev: fmtCount(prevBonus), delta: bonusDelta })
    }
    if (hasSeeding) {
        addCard("seeding", {
            chart: chartToggle("seeding"), label: "Seeding", icon: ICON_GLOBE, color: metricColor("seeding"), value: fmtCount(currentSeeding, "torrents"), prev: fmtCount(prevSeeding), delta: seedingDelta })
    }
    if (hasSeedsize) {
        addCard("seedsize", {
            chart: chartToggle("seedsize"),
            label: "Seed Size",
            icon: ICON_DB,
            color: metricColor("seedsize"),
            value: currentSeedsize != null ? bytesToString(currentSeedsize, settings.unitSystem) : "—",
            prev: prevSeedsize != null ? bytesToString(prevSeedsize, settings.unitSystem) : "—",
            delta: seedsizeDelta,
        })
    }
    if (hasUploads) {
        addCard("uploads", {
            chart: chartToggle("uploads"), label: "Uploads", icon: ICON_UPLOAD, color: metricColor("uploads"), value: fmtCount(currentUploads, "torrents"), prev: fmtCount(prevUploads), delta: uploadsDelta })
    }
    if (hasSnatched) {
        addCard("snatched", {
            chart: chartToggle("snatched"), label: "Snatched", icon: ICON_DOWNLOAD, color: metricColor("snatched"), value: fmtCount(currentSnatched, "torrents"), prev: fmtCount(prevSnatched), delta: snatchedDelta })
    }
    if (hasTokens) {
        addCard("tokens", {
            chart: chartToggle("tokens"), label: "Tokens", icon: ICON_TICKET, color: metricColor("tokens"), value: fmtCount(currentTokens, "tokens"), prev: fmtCount(prevTokens), delta: tokensDelta })
    }
    if (hasRequiredRatio) {
        const meetsRequired = currentRequiredRatio != null && currentRatioNum >= currentRequiredRatio
        addCard("required_ratio", {
            chart: chartToggle("required_ratio"),
            label: "Req. Ratio",
            icon: ICON_SCALE,
            color: metricColor("required_ratio"),
            value: currentRequiredRatio != null ? currentRequiredRatio.toFixed(2) : "—",
            prev: prevRequiredRatio != null ? prevRequiredRatio.toFixed(2) : "—",
            // A rising requirement is bad news, so its colours run the other way.
            chips: (
                <div className="flex items-center gap-1 shrink-0">
                    {currentRequiredRatio != null && (
                        <MetricChip tone={meetsRequired ? "success" : "danger"}>{meetsRequired ? "✓ OK" : "⚠ Below"}</MetricChip>
                    )}
                    {prevRequiredRatio != null && !requiredRatioDelta.isZero && (
                        <MetricChip tone={requiredRatioDelta.isPositive ? "danger" : "success"}>{requiredRatioDelta.text}</MetricChip>
                    )}
                </div>
            ),
        })
    }
    if (hasAvgSeedtime) {
        addCard("average_seedtime", {
            chart: chartToggle("average_seedtime"),
            label: "Avg Seedtime",
            icon: <ClockIcon strokeWidth={2.2} />,
            color: metricColor("average_seedtime"),
            value: currentAvgSeedtime != null ? formatDuration(currentAvgSeedtime) : "—",
            valueTitle: formatDetailedDuration(currentAvgSeedtime),
            prev: prevAvgSeedtime != null ? formatDuration(prevAvgSeedtime) : "—",
            prevTitle: formatDetailedDuration(prevAvgSeedtime),
            delta: avgSeedtimeDelta,
            upTone: "success",
        })
    }

    // 3. Custom Metrics (from tracker definition & scraped stats)
    const customMetricDefs: Record<string, string> = {
        ...(tracker?.definition?.custom_metrics || {}),
    }

    if (tracker?.definition?.steps) {
        for (const step of tracker.definition.steps) {
            if (step.response?.custom) {
                for (const cf of step.response.custom) {
                    if (cf.key && !customMetricDefs[cf.key]) {
                        customMetricDefs[cf.key] = cf.type
                    }
                }
            }
        }
    }

    // Unique keys from both definition and scraped stats
    const allCustomKeys = Array.from(new Set([...Object.keys(customMetricDefs), ...Object.keys(customMetrics)]))

    for (const key of allCustomKeys) {
        addCard(`custom_${key}`, {
            label: formatMetricTitle(key),
            labelTitle: key,
            icon: ICON_SPARKLES,
            color: metricColor("custom"),
            value: formatCustomMetricValue(customMetrics[key], customMetricDefs[key], settings.unitSystem),
        })
    }

    const secondaryRows: (typeof secondaryCards)[] = []
    let rowStart = 0
    for (const size of balancedRowSizes(secondaryCards.length, metricsPerRow)) {
        secondaryRows.push(secondaryCards.slice(rowStart, rowStart + size))
        rowStart += size
    }

    // The metrics that have a card to click, so can go on the chart.
    const chartable = new Set<HistoryMetricKey>(["upload", "download", "buffer", "ratio"])
    for (const id of secondaryCards.map((c) => c.id)) {
        const key = id === "raw-buffer" ? "raw_buffer" : id === "bonus" ? "bonus_points" : id
        if (key in HISTORY_METRICS) chartable.add(key as HistoryMetricKey)
    }
    if (hasBonus) chartable.add("bonus_points")
    // What the points would buy, for each conversion the site has.
    const chartsUpload = hasBonus && Boolean(uploadConversion)
    const chartsTokens = hasBonus && Boolean(tracker.definition?.bonus_conversion?.tokens)
    if (chartsUpload) {
        chartable.add("redeemable")
        chartable.add("potential_upload")
    }
    if (chartsTokens) {
        chartable.add("redeemable_tokens")
        chartable.add("potential_tokens")
    }
    const chartMetrics = chartPrefs.metrics.filter((k) => chartable.has(k)).map((k) => HISTORY_METRICS[k])
    // Freeleech within the chart's points, for shading.
    const chartTimes = (chartData ?? []).map((dp) => dp.timestamp.getTime())
    const chartFreeleech = chartTimes.length > 0 ? freeleechBands(freeleech.events, Math.min(...chartTimes), Math.max(...chartTimes)) : []

    // At or above the buffer ratio, so buffer isn't negative.
    const ratioIsGood = currentRatioNum >= bufferRatio
    const arrow = (d: { isPositive: boolean; isNegative: boolean }) => (d.isPositive ? "↑" : d.isNegative ? "↓" : "")

    return (
        <PageShell>
            <div>
                <BackLink />
            </div>

            <TrackerProfileHeader
                tracker={tracker}
                sources={sources}
                onManageSources={() => setEditTab("sources")}
                onOpenUserscript={hasUserscript(tracker.slug) ? handleOpenUserscript : undefined}
                freeleechActive={freeleech.active.length > 0}
                freeleechLine={<TrackerFreeleechLine tracker={tracker} active={freeleech.active} scheduled={freeleech.scheduled} onOpen={showEvent} />}
                actions={
                    <>
                        <IconButton variant="ghost" onClick={() => setEditTab("details")} icon={<PencilIcon />} aria-label="Edit tracker" />
                        <RefreshButton
                            variant="ghost"
                            onClick={handleRefresh}
                            busy={isRefreshingAll}
                            disabled={isSyncingSources}
                            what="this tracker's data"
                        />
                        {canSync && (
                            <div className="relative">
                                <IconButton
                                    variant="ghost"
                                    onClick={syncSources}
                                    disabled={isSyncingSources || isRefreshingAll}
                                    aria-label={isSyncingSources ? "Syncing…" : sourceSyncFeedback === "Synced" ? "Synced" : "Sync now"}
                                    title="Sync now: fetch new data from this tracker's API and qui sources, then reload the page"
                                    icon={
                                        sourceSyncFeedback === "Synced" && !isSyncingSources ? (
                                            <CheckIcon className="text-success-fg" />
                                        ) : (
                                            <SyncIcon className={isSyncingSources || isRefreshingAll ? "animate-pulse text-accent-fg" : ""} />
                                        )
                                    }
                                />
                                {/* Failures show here once there's data; before that the banner below says it. */}
                                {hasData && sourceSyncFeedback && sourceSyncFeedback !== "Synced" && (
                                    <div className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 bg-raised text-danger-fg text-2xs font-medium rounded-lg shadow-md border border-danger-line w-max max-w-xs">
                                        {sourceSyncFeedback}
                                    </div>
                                )}
                            </div>
                        )}
                    </>
                }
            />

            {/* No Data Yet: explains why the page is empty and offers the next step */}
            {!hasData && (
                <Alert
                    tone="info"
                    icon={
                        <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                        </svg>
                    }
                    action={
                        <>
                            {sources.length === 0 && (
                                <Button variant="primary" onClick={() => setEditTab("sources")}>
                                    Set Up Sources
                                </Button>
                            )}
                            {canSync && (
                                <Button
                                    variant="primary"
                                    onClick={syncSources}
                                    disabled={isSyncingSources}
                                    icon={<SyncIcon className={isSyncingSources ? "animate-pulse" : ""} />}
                                >
                                    {isSyncingSources ? "Syncing..." : "Sync Now"}
                                </Button>
                            )}
                            {sources.some((s) => s.source === "userscript") && hasUserscript(tracker.slug) && (
                                <Button onClick={handleOpenUserscript}>Open Userscript ↗</Button>
                            )}
                        </>
                    }
                >
                    {sources.length === 0
                        ? "No data yet. This tracker has no data sources enabled, so nothing is being collected."
                        : canSync
                        ? "No data yet. Sync now to fetch the first data point, or wait for the next scheduled sync."
                        : "No data yet. Data will appear once the userscript sends it while you browse the tracker."}
                    {sourceSyncFeedback && sourceSyncFeedback !== "Synced" && (
                        <span className="block mt-1 text-danger-strong font-semibold">{sourceSyncFeedback}</span>
                    )}
                </Alert>
            )}

            {/* Performance Stats Section */}
            <div className="space-y-3">
                <StatSectionHeading
                    title="Performance Metrics"
                    icon={<PerformanceIcon />}
                    note={hasData && stats.start && stats.end && <>{formatDate(stats.start)} – {formatDate(stats.end)}</>}
                    trailing={rangePills}
                />

                {/* 1. Key Performance Metrics (Always 4-wide on desktop, prominent Hero cards) */}
                <div className={`grid grid-cols-2 lg:grid-cols-4 gap-4 ${statsDim}`}>
                    <HeroStat
                        label="Upload"
                        icon={ICON_ARROW_UP}
                        color={metricColor("upload")}
                        value={currentUpload != null ? bytesToString(currentUpload, settings.unitSystem) : "—"}
                        delta={<HeroDelta tone={uploadDelta.isPositive ? "success" : uploadDelta.isNegative ? "danger" : "neutral"}>{arrow(uploadDelta)}{uploadDelta.text}</HeroDelta>}
                        prev={prevUpload != null ? bytesToString(prevUpload, settings.unitSystem) : "—"}
                        chart={chartToggle("upload")}
                    />
                    <HeroStat
                        label="Download"
                        icon={ICON_ARROW_DOWN}
                        color={metricColor("download")}
                        value={currentDownload != null ? bytesToString(currentDownload, settings.unitSystem) : "—"}
                        // More download isn't bad news, so a fall is neutral rather than danger.
                        delta={<HeroDelta tone={downloadDelta.isPositive ? undefined : "neutral"}>{arrow(downloadDelta)}{downloadDelta.text}</HeroDelta>}
                        prev={prevDownload != null ? bytesToString(prevDownload, settings.unitSystem) : "—"}
                        chart={chartToggle("download")}
                    />
                    <HeroStat
                        label="Buffer"
                        title={`Upload ÷ ${bufferRatio.toFixed(2)} buffer ratio − download`}
                        icon={ICON_DB}
                        color={metricColor("buffer")}
                        iconState={displayBufferBytes != null && displayBufferBytes < 0 ? "bad" : undefined}
                        value={formatBuffer(displayBufferBytes)}
                        valueClassName={
                            displayBufferBytes == null
                                ? "text-fg-subtle"
                                : displayBufferBytes > 0
                                ? "text-fg"
                                : displayBufferBytes === 0
                                ? "text-fg-secondary"
                                : "text-danger-fg"
                        }
                        delta={<HeroDelta tone={bufferDelta.isPositive ? "success" : bufferDelta.isNegative ? "danger" : "neutral"}>{arrow(bufferDelta)}{bufferDelta.text}</HeroDelta>}
                        prev={formatBuffer(displayPrevBufferBytes)}
                        chart={chartToggle("buffer")}
                    />
                    <HeroStat
                        label="Ratio"
                        icon={ICON_SCALE}
                        color={metricColor("ratio")}
                        iconState={ratioIsGood ? "good" : "warn"}
                        value={currentRatioStr}
                        valueClassName={
                            currentRatioStr === "—" ? "text-fg-subtle" : ratioIsGood ? "text-success-fg" : "text-warning-fg"
                        }
                        delta={
                            <HeroDelta tone={deltaRatio !== null && deltaRatio > 0 ? "success" : deltaRatio !== null && deltaRatio < 0 ? "danger" : "neutral"}>
                                {deltaRatio === null ? "—" : deltaRatio > 0 ? `↑ +${deltaRatio.toFixed(2)}` : deltaRatio < 0 ? `↓ ${deltaRatio.toFixed(2)}` : "±0.00"}
                            </HeroDelta>
                        }
                        prev={prevRatioStr}
                        chart={chartToggle("ratio")}
                    />
                </div>

                {/* 2. Additional / Secondary Metrics (Balanced, 2-Line Mini Cards) */}
                {secondaryCards.length > 0 && (
                    <div className="space-y-2 pt-1">
                        <StatSectionHeading
                            as="h3"
                            title="Additional Tracker Metrics"
                            icon={<AdditionalMetricsIcon />}
                            tone="neutral"
                            trailing={<CountBadge count={secondaryCards.length} noun="metric" />}
                        />

                        <div className={`space-y-2.5 ${statsDim}`}>
                            {secondaryRows.map((rowCards, rIdx) => (
                                <div key={rIdx} className="flex gap-2.5">
                                    {rowCards.map((c) => c.node)}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* History: the metrics picked above, over the same range */}
            <section className="space-y-3">
                <HistoryHeading
                    chartPrefs={chartPrefs}
                    setChartPrefs={setChartPrefs}
                    canClear={chartMetrics.length > 0}
                    hasFreeleech={chartMetrics.length > 0 && chartFreeleech.length > 0}
                />
                <Card className="p-4 sm:p-5">
                    {chartError ? (
                        <ErrorBanner message={`Failed to load chart data: ${chartError.message || "Unknown error"}`} onAction={refetchChart} />
                    ) : chartMetrics.length === 0 ? (
                        <ChartPlaceholder>Click any metric above to chart its history.</ChartPlaceholder>
                    ) : !chartData || chartData.length === 0 ? (
                        <ChartPlaceholder loading={isChartLoading}>
                            {isChartLoading ? "Loading history…" : "No data points recorded for this tracker in the selected range."}
                        </ChartPlaceholder>
                    ) : (
                        <div className={`${chartDim} ${isChartShowingPreviousRange ? "pointer-events-none" : ""}`}>
                            <TrackerHistoryChart
                                data={chartData}
                                metrics={chartMetrics}
                                bonusConversion={tracker.definition?.bonus_conversion}
                                bufferRatio={bufferRatio}
                                isZoomed={chartPrefs.zoomed}
                                freeleech={chartPrefs.freeleech ? chartFreeleech : undefined}
                                onPointClick={handlePointClick}
                            />
                        </div>
                    )}
                </Card>
            </section>

            {/* Dedicated Bonus Points Section (renders when bonus_conversion is configured) */}
            <BonusPointsSection
                tracker={tracker}
                stats={liveFigures.stats}
                currentUpload={liveFigures.currentUpload}
                currentDownload={liveFigures.currentDownload}
                currentBufferBytes={liveFigures.currentBufferBytes}
                bufferRatio={bufferRatio}
                currentBonus={liveFigures.currentBonus}
                prevBonus={liveFigures.prevBonus}
                bonusDelta={liveFigures.bonusDelta}
                dimClass={liveDim}
                bonusChart={hasBonus ? chartToggle("bonus_points") : undefined}
                redeemableChart={chartsUpload ? chartToggle("redeemable") : undefined}
                potentialUploadChart={chartsUpload ? chartToggle("potential_upload") : undefined}
                redeemableTokensChart={chartsTokens ? chartToggle("redeemable_tokens") : undefined}
                potentialTokensChart={chartsTokens ? chartToggle("potential_tokens") : undefined}
            />

            {/* Dedicated User Group Progression Section (renders when user_groups or milestones are configured) */}
            <div ref={progressionSectionRef}>
                <UserGroupProgressionSection
                    tracker={tracker}
                    stats={liveFigures.stats}
                    currentUpload={liveFigures.currentUpload}
                    currentDownload={liveFigures.currentDownload}
                    currentRatio={liveFigures.currentRatio}
                    currentSeedsize={liveFigures.currentSeedsize}
                    currentAvgSeedtime={liveFigures.currentAvgSeedtime}
                    currentBonus={liveFigures.currentBonus}
                    currentUploads={liveFigures.currentUploads}
                    customMetrics={customMetrics}
                    dimClass={liveDim}
                    initialExpanded={activeTab === "progression"}
                />
            </div>

            {/* Tracker Automations */}
            <TrackerAutomationsSection
                trackerSlug={tracker.slug}
                trackerName={tracker.name}
            />

            {/* Freeleech Events */}
            <TrackerEventsSection trackerSlug={tracker.slug} highlightId={highlightedEventId} />

            {/* Tracker Actions */}
            <TrackerActionsSection
                trackerSlug={tracker.slug}
                trackerName={tracker.name}
                isActive={tracker.is_active}
            />

            {/* Prowlarr Indexers: only once Prowlarr is set up, as they're read through it. */}
            {integrations.prowlarr === true && (
                <TrackerProwlarrSection
                    trackerSlug={tracker.slug}
                    trackerName={tracker.name}
                    trackerUrl={tracker.url}
                />
            )}

            {/* qui Client Stats: once qui is set up, or while a link or the qui
                source is left from before it was disconnected, so it can be removed. */}
            {(integrations.qui === true || quiLeftover) && (
                <TrackerQuiSection
                    trackerSlug={tracker.slug}
                    trackerName={tracker.name}
                    onSourceChange={() => refetch()}
                />
            )}

            {/* Edit Drawer */}
            <TrackerEditDrawer
                tracker={editTab ? tracker : null}
                initialTab={editTab ?? undefined}
                onClose={closeEdit}
                onSaved={() => refetch()}
                // The page is gone: back to wherever it was opened from.
                onDeleted={() => back?.go()}
            />

            {/* Userscript Modal */}
            <UserscriptDrawer {...userscript.drawerProps} />
        </PageShell>
    )
}



// The page before the tracker loads. Only the header and the figures wait on
// data: the Back link, headings, range pills and chart controls are the real
// ones, and work already (they keep their state in the URL and this browser,
// so the page picks them up when it arrives). With a cached tracker the header
// is the real one too, without its buttons.
function TrackerDetailSkeleton({ cached }: { cached?: CachedTracker }) {
    const { pills: rangePills } = useTrackerWindow()
    const [chartPrefs, setChartPrefs] = useStoredState(HISTORY_CHART_KEY, HISTORY_CHART_DEFAULTS, parseHistoryChartPrefs)
    const heroes = [
        { label: "Upload", icon: ICON_ARROW_UP, color: metricColor("upload") },
        { label: "Download", icon: ICON_ARROW_DOWN, color: metricColor("download") },
        { label: "Buffer", icon: ICON_DB, color: metricColor("buffer") },
        { label: "Ratio", icon: ICON_SCALE, color: metricColor("ratio") },
    ] as const

    return (
        <PageShell>
            <div>
                <BackLink />
            </div>

            {/* Header: banner, overlapping avatar, name, sources */}
            {cached ? (
                <TrackerProfileHeader tracker={cached.tracker} sources={cached.sources} actions={null} />
            ) : (
                <Card className="overflow-hidden" aria-hidden>
                    <Skeleton className="h-24 sm:h-28 rounded-none" />
                    <div className="px-5 sm:px-7 pb-5 sm:pb-6 flex flex-col sm:flex-row gap-x-5 gap-y-3">
                        <div className="-mt-10 relative w-fit rounded-[28px] bg-surface p-1">
                            <Skeleton className="w-20 h-20 rounded-3xl" />
                        </div>
                        <div className="flex-1 sm:pt-3 space-y-2.5">
                            <div className="space-y-2">
                                <Skeleton className="h-8 w-48 rounded-md" />
                                <Skeleton className="h-4 w-64" />
                            </div>
                            <Skeleton className="h-4 w-72 mt-3" />
                        </div>
                    </div>
                </Card>
            )}

            <div className="space-y-3">
                <StatSectionHeading
                    title="Performance Metrics"
                    icon={<PerformanceIcon />}
                    trailing={rangePills}
                />
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    {heroes.map((h) => (
                        <HeroStat
                            key={h.label}
                            label={h.label}
                            icon={h.icon}
                            color={h.color}
                            value={<Skeleton className="h-8 sm:h-9 w-28 rounded-md" />}
                            delta={<Skeleton className="h-5 w-20 rounded-md" />}
                            prev={<Skeleton className="inline-block align-middle h-3 w-12" />}
                        />
                    ))}
                </div>
            </div>

            <section className="space-y-3">
                <HistoryHeading chartPrefs={chartPrefs} setChartPrefs={setChartPrefs} canClear={chartPrefs.metrics.length > 0} />
                <Card className="p-4 sm:p-5">
                    <ChartPlaceholder loading>Loading history…</ChartPlaceholder>
                </Card>
            </section>
        </PageShell>
    )
}

function TrackerLoadError({ message, onRetry }: { message?: string; onRetry: () => void }) {
    return (
        <PageShell>
            <div className="bg-surface rounded-2xl border border-danger-line p-8 sm:p-10 text-center shadow-sm max-w-lg mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-danger-soft border border-danger-line text-danger-fg flex items-center justify-center mx-auto mb-5 shadow-2xs">
                    <WarningIcon className="w-7 h-7" />
                </div>
                <h2 className="text-xl font-bold text-fg mb-2">Failed to Load Tracker</h2>
                <p className="text-sm text-fg-muted mb-6 leading-relaxed">
                    {message || "An unexpected error occurred while communicating with the tracker service."}
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Button variant="primary" onClick={onRetry} icon={<RefreshIcon />} className="w-full sm:w-auto">
                        Try Again
                    </Button>
                    <BackLink className={`${buttonClass("secondary")} w-full sm:w-auto`}>
                        {(label) => `Back to ${label}`}
                    </BackLink>
                </div>
            </div>
        </PageShell>
    )
}
