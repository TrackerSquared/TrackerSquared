import { useState, useMemo, useEffect, useRef, useCallback } from "react"
import { useParams, useSearchParams, Link, useNavigate } from "react-router-dom"
import {
    bytesToString,
    formatDeltaBytes,
    formatDeltaNumber,
    formatDeltaRatio,
    formatRatio,
    formatDate,
    formatRelativeTime,
    formatDuration,
    formatDetailedDuration,
    formatDeltaDuration,
} from "../utils/format"
import { useTracker } from "../hooks/useTracker"
import { useTrackerData } from "../hooks/useTrackerData"
import { getTrackerData, getTrackers } from "../api/tracker"
import { GraphContainer } from "../components/ui/GraphContainer"
import { SectionCard } from "../components/ui/SectionCard"
import { TrackerAvatar } from "../components/ui/TrackerAvatar"

import { LineChart } from "../components/charts/LineChart"
import { ActivityChart } from "../components/charts/ActivityChart"
import { TrackerEditDrawer } from "../ui/TrackerEditDrawer"
import { isTrackerEditTab, type TrackerEditTab } from "../ui/tracker-settings/editTabs"
import { UserscriptDrawer } from "../ui/UserscriptDrawer"
import { useUserscriptInstall } from "../hooks/useUserscriptInstall"
import { useUserscripts } from "../hooks/useUserscripts"
import { TrackerActionsSection } from "../ui/TrackerActionsSection"
import { TrackerProwlarrSection } from "../ui/prowlarr/TrackerProwlarrSection"
import { TrackerQuiSection } from "../ui/qui/TrackerQuiSection"
import { TrackerAutomationsSection } from "../ui/automations/TrackerAutomationsSection"
import { isMetricSupportedByTracker } from "../utils/metricRegistry"
import { useSettings } from "../context/SettingsContext"
import { BonusPointsSection } from "../components/tracker/BonusPointsSection"
import { UserGroupProgressionSection } from "../components/tracker/UserGroupProgressionSection"
import { calculateEffectiveBuffer } from "../utils/bonusConversion"
import type { DataPointSource, DataSource, QueryRange, Stats, Tracker, TrackerStats } from "../types/tracker"
import { useQuery } from "../hooks/useQuery"
import { findTrackerBySlug } from "../utils/trackers"
import { NotTrackingPage } from "../components/tracker/NotTrackingPage"
import { useSourceSync } from "../hooks/useSourceSync"
import { TrackerTags } from "../components/tracker/TrackerTags"
import { TrackerWarningButton } from "../components/tracker/TrackerWarningButton"
import { DATA_SOURCES, isDataSource } from "../utils/sources"
import queryCache from "../utils/cache"
import type { TimeFormatOption } from "../types/settings"
import { RefreshButton } from "../components/common/RefreshButton"
import { SyncIcon } from "../components/ui/SyncIcon"
import { useUrlState } from "../hooks/useUrlState"
import { useStoredState } from "../hooks/useStoredState"
import { oneOfParam, parseFlags, storageKey } from "../utils/viewState"

const GRAPH_RANGE_OPTIONS: { label: string; value: QueryRange; title: string }[] = [
    { label: "1h", value: "1h", title: "Last 1 Hour" },
    { label: "6h", value: "6h", title: "Last 6 Hours" },
    { label: "1d", value: "1d", title: "Last 24 Hours" },
    { label: "1w", value: "1w", title: "Last 7 Days (Default)" },
    { label: "1m", value: "1m", title: "Last 30 Days" },
]

const GRAPH_RANGE_PARAM = oneOfParam<QueryRange>(GRAPH_RANGE_OPTIONS.map((o) => o.value))
// The overview's pills use the settings' own values, "1m" for a month.
const OVERVIEW_RANGE_PARAM = oneOfParam<QueryRange>(["1d", "1w", "1m"])

const TRAFFIC_CHART_KEY = storageKey("tracker", "traffic_chart")
const TRAFFIC_CHART_DEFAULTS = {
    zoomed: true,
    upload: false,
    download: false,
    buffer: true,
    rawBuffer: false,
    ratio: true,
    bonusPoints: false,
    seedsize: false,
    requiredRatio: false,
}
const parseTrafficChart = (v: unknown) => parseFlags(v, TRAFFIC_CHART_DEFAULTS)

const ACTIVITY_CHART_KEY = storageKey("tracker", "activity_chart")
const ACTIVITY_CHART_DEFAULTS = { zoomed: true, seeding: true, uploads: true, snatched: true, tokens: true }
const parseActivityChart = (v: unknown) => parseFlags(v, ACTIVITY_CHART_DEFAULTS)

// A setter for one flag of a stored flag set, taking a value or an updater
// like useState's.
function flagSetter<T extends Record<string, boolean>>(
    setFlags: (update: (prev: T) => T) => void,
    key: keyof T
) {
    return (update: boolean | ((prev: boolean) => boolean)) =>
        setFlags((prev) => ({ ...prev, [key]: typeof update === "function" ? update(prev[key]) : update }))
}

const LAST_SYNC_LABELS: Record<DataSource, string> = {
    api: "Last API Sync",
    qui: "Last qui Sync",
    userscript: "Last Scrape",
}

// A date shown both ways: the user's chosen format large, the other one small
// underneath.
function DualDate({ date, timeFormat, includeTime = true, empty }: {
    date: Date | string | null
    timeFormat: TimeFormatOption
    includeTime?: boolean
    empty: string
}) {
    if (!date) {
        return <div className="font-bold text-slate-800 dark:text-slate-200 text-base">{empty}</div>
    }

    const absolute = formatDate(date, includeTime)
    const relative = formatRelativeTime(date, true)
    const [primary, secondary] = timeFormat === "absolute" ? [absolute, relative] : [relative, absolute]

    return (
        <>
            <div className="font-bold text-slate-800 dark:text-slate-200 text-base">{primary}</div>
            <div className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{secondary}</div>
        </>
    )
}

const EMPTY_STATS: Stats = { upload: null, download: null, bonus_points: null, seeding: null }

function emptyTrackerStats(trackerId: number): TrackerStats {
    const epoch = new Date(0)
    return {
        tracker_id: trackerId,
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

// /trackers/:slug. Resolves the slug against the tracker list, then shows the
// tracker by id (the rest of the API is still id-based).
export function TrackerDetail() {
    const { slug = "" } = useParams<{ slug: string }>()
    const { data: trackers, error, refetch } = useQuery<Tracker[]>("trackers:all", () => getTrackers())

    if (!trackers) {
        if (error) return <TrackerLoadError message={error.message} onRetry={() => refetch(true)} />
        return <TrackerDetailSkeleton />
    }
    const tracker = findTrackerBySlug(trackers, slug)
    if (!tracker) return <NotTrackingPage slug={slug} />
    return <TrackerDetailView id={tracker.id} />
}

function TrackerDetailView({ id }: { id: number }) {
    const { settings } = useSettings()
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const defaultRange = settings.defaultDashboardRange || "1w"
    const [overviewRange, setOverviewRange] = useUrlState("range", OVERVIEW_RANGE_PARAM, defaultRange)
    const activeTab = searchParams.get("tab")
    const progressionSectionRef = useRef<HTMLDivElement>(null)

    const { tracker, stats: loadedStats, customMetrics, sources, isLoading, error, refetch } = useTracker(id, overviewRange)
    // A tracker with no data points yet has no stats. Reading from an all-null
    // stats object keeps every metric showing "—" without null checks everywhere.
    const hasData = loadedStats !== null
    const stats = loadedStats ?? emptyTrackerStats(id)
    const { canSync, isSyncing: isSyncingSources, feedback: sourceSyncFeedback, sync: syncSources } =
        useSourceSync(id, sources, () => refetch(true))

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

    // Each chart's range is in the URL. Its lines and zoom are a view
    // preference, remembered in this browser and shared by every tracker.
    const [graphRange, setGraphRange] = useUrlState("traffic_range", GRAPH_RANGE_PARAM, defaultRange)
    const [traffic, setTraffic] = useStoredState(TRAFFIC_CHART_KEY, TRAFFIC_CHART_DEFAULTS, parseTrafficChart)
    const [isZoomed, setIsZoomed] = [traffic.zoomed, flagSetter(setTraffic, "zoomed")]
    const [showUpload, setShowUpload] = [traffic.upload, flagSetter(setTraffic, "upload")]
    const [showDownload, setShowDownload] = [traffic.download, flagSetter(setTraffic, "download")]
    const [showBuffer, setShowBuffer] = [traffic.buffer, flagSetter(setTraffic, "buffer")]
    const [showRawBuffer, setShowRawBuffer] = [traffic.rawBuffer, flagSetter(setTraffic, "rawBuffer")]
    const [showRatio, setShowRatio] = [traffic.ratio, flagSetter(setTraffic, "ratio")]
    const [showBonusPoints, setShowBonusPoints] = [traffic.bonusPoints, flagSetter(setTraffic, "bonusPoints")]
    const [showSeedsize, setShowSeedsize] = [traffic.seedsize, flagSetter(setTraffic, "seedsize")]
    const [showRequiredRatio, setShowRequiredRatio] = [traffic.requiredRatio, flagSetter(setTraffic, "requiredRatio")]

    const [activityGraphRange, setActivityGraphRange] = useUrlState("activity_range", GRAPH_RANGE_PARAM, defaultRange)
    const [activity, setActivity] = useStoredState(ACTIVITY_CHART_KEY, ACTIVITY_CHART_DEFAULTS, parseActivityChart)
    const [isActivityZoomed, setIsActivityZoomed] = [activity.zoomed, flagSetter(setActivity, "zoomed")]
    const [showSeeding, setShowSeeding] = [activity.seeding, flagSetter(setActivity, "seeding")]
    const [showUploads, setShowUploads] = [activity.uploads, flagSetter(setActivity, "uploads")]
    const [showSnatched, setShowSnatched] = [activity.snatched, flagSetter(setActivity, "snatched")]
    const [showTokens, setShowTokens] = [activity.tokens, flagSetter(setActivity, "tokens")]

    const overviewRangeOptions = useMemo<{ label: string; value: QueryRange; title: string }[]>(() => [
        { label: "1d", value: "1d", title: "Last 24 Hours" + (settings.defaultDashboardRange === "1d" ? " (Default)" : "") },
        { label: "1w", value: "1w", title: "Last 7 Days" + (settings.defaultDashboardRange === "1w" ? " (Default)" : "") },
        { label: "1m", value: "1m", title: "Last 30 Days" + (settings.defaultDashboardRange === "1m" ? " (Default)" : "") },
    ], [settings.defaultDashboardRange])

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

    const calculateTimeRange = useCallback((range: QueryRange, anchorMs: number): { from: Date; to: Date } => {
        let ms = 7 * 24 * 3600 * 1000
        switch (range) {
            case "1h":
                ms = 1 * 3600 * 1000
                break
            case "6h":
                ms = 6 * 3600 * 1000
                break
            case "1d":
                ms = 24 * 3600 * 1000
                break
            case "1w":
                ms = 7 * 24 * 3600 * 1000
                break
            case "1m":
                ms = 30 * 24 * 3600 * 1000
                break
        }
        return {
            from: new Date(anchorMs - ms),
            to: new Date(anchorMs),
        }
    }, [])

    const [timeAnchor, setTimeAnchor] = useState(() => Date.now())

    const { from: graphFrom, to: graphTo } = useMemo(() => {
        return calculateTimeRange(graphRange, timeAnchor)
    }, [calculateTimeRange, graphRange, timeAnchor])

    const { from: activityGraphFrom, to: activityGraphTo } = useMemo(() => {
        return calculateTimeRange(activityGraphRange, timeAnchor)
    }, [calculateTimeRange, activityGraphRange, timeAnchor])

    const {
        data: chartData,
        isLoading: isChartLoading,
        error: chartError,
        refetch: refetchChart,
    } = useTrackerData(id, graphFrom, graphTo)

    const {
        data: activityChartData,
        isLoading: isActivityChartLoading,
        error: activityChartError,
        refetch: refetchActivityChart,
    } = useTrackerData(id, activityGraphFrom, activityGraphTo)

    const [isRefreshingAll, setIsRefreshingAll] = useState(false)

    const handleRefresh = async () => {
        setIsRefreshingAll(true)
        const now = Date.now()
        setTimeAnchor(now)
        try {
            queryCache.invalidatePrefix(`tracker:${id}`)
            queryCache.invalidatePrefix(`tracker_stats:${id}`)
            queryCache.invalidatePrefix(`tracker_data:${id}`)
            queryCache.invalidatePrefix(`tracker_progression:${id}`)
            queryCache.invalidatePrefix(`tracker_group_events:${id}`)
            queryCache.invalidatePrefix(`tracker_targets:${id}`)
            queryCache.invalidatePrefix(`tracker_actions:${id}`)

            const nextGraphBounds = calculateTimeRange(graphRange, now)
            const nextActivityBounds = calculateTimeRange(activityGraphRange, now)

            await Promise.all([
                refetch(true),
                getTrackerData(id, { resolution: "auto", from: nextGraphBounds.from, to: nextGraphBounds.to }, true),
                getTrackerData(id, { resolution: "auto", from: nextActivityBounds.from, to: nextActivityBounds.to }, true),
            ])
        } finally {
            setIsRefreshingAll(false)
        }
    }

    const handleOverviewRangeChange = (newRange: QueryRange) => {
        if (newRange !== overviewRange) setOverviewRange(newRange)
    }

    const handlePointClick = (point: { timestamp: Date; source?: DataPointSource }) => {
        // Downsampled chart points are "aggregated", which the datapoints page
        // can't look up directly, so only real sources are passed along.
        const pointSource = isDataSource(point.source) ? `&point_source=${point.source}` : ""
        navigate(`/datapoints?tracker_id=${id}&timestamp=${encodeURIComponent(point.timestamp.toISOString())}${pointSource}`)
    }

    // Only show full-page skeleton on initial mount when no data is in memory yet
    if (isLoading && !tracker) {
        return (
            <TrackerDetailSkeleton />
        )
    }

    // Dedicated Error State
    if (error && !tracker) {
        return (
            <TrackerLoadError message={error.message} onRetry={() => refetch(true)} />
        )
    }

    // 404 / Not Found State
    if (!tracker) {
        return (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 text-center shadow-sm max-w-lg mx-auto">
                    <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-5 text-xl font-bold">
                        ?
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">Tracker Not Found</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
                        The requested tracker could not be found or has been removed.
                    </p>
                    <Link
                        to="/"
                        className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-xs"
                    >
                        Back to Dashboard
                    </Link>
                </div>
            </div>
        )
    }

    // Metrics Calculations

    // Resolved Traffic Values
    const currentUpload = stats.current.upload
    const prevUpload = stats.previous.upload
    const currentDownload = stats.current.download
    const prevDownload = stats.previous.download

    // Current Buffer & Delta
    const hasTraffic = currentUpload != null && currentDownload != null
    const hasPrevTraffic = prevUpload != null && prevDownload != null
    const currentBufferBytes = hasTraffic ? currentUpload! - currentDownload! : null
    const prevBufferBytes = hasPrevTraffic ? prevUpload! - prevDownload! : null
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
    // range. Missing values show "—" rather than being filled from the charts,
    // which have their own range selectors.
    const currentBonus = stats.current.bonus_points
    const prevBonus = stats.previous.bonus_points
    const rawBonusDelta = stats.delta.bonus_points ?? (currentBonus != null && prevBonus != null ? currentBonus - prevBonus : null)
    const bonusDelta = formatDeltaNumber(rawBonusDelta)

    // Bonus Conversion & Effective Buffer
    const uploadConversion = tracker.definition?.bonus_conversion?.upload
    const effectiveBuffer = calculateEffectiveBuffer(currentBufferBytes, currentBonus, uploadConversion, {
        upload: currentUpload,
        download: currentDownload,
    })
    const prevEffectiveBuffer = calculateEffectiveBuffer(prevBufferBytes, prevBonus, uploadConversion, {
        upload: prevUpload,
        download: prevDownload,
    })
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

    const secondaryCards: { id: string; node: React.ReactNode }[] = []

    if (hasBonusConversion && settings.combineBonusAndBuffer && currentBufferBytes != null) {
        const deltaRawBytes = deltaBufferBytes
        const rawDelta = formatDeltaBytes(deltaRawBytes, settings.unitSystem)
        secondaryCards.push({
            id: "raw-buffer",
            node: (
                <div
                    key="raw-buffer"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border border-sky-100/80 dark:border-sky-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Raw Buffer
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                                rawDelta.isPositive
                                    ? "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 ring-1 ring-sky-600/20 dark:ring-sky-500/30"
                                    : rawDelta.isNegative
                                    ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                            }`}
                        >
                            {rawDelta.isPositive && "↑"}
                            {rawDelta.isNegative && "↓"}
                            {rawDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {formatBuffer(currentBufferBytes)}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {formatBuffer(prevBufferBytes)}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (showBonusInSecondary) {
        secondaryCards.push({
            id: "bonus",
            node: (
                <div
                    key="bonus"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Bonus Points
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${bonusDelta.isPositive
                                    ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30"
                                    : bonusDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {bonusDelta.isPositive && "↑"}
                            {bonusDelta.isNegative && "↓"}
                            {bonusDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentBonus != null ? currentBonus.toLocaleString() : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevBonus != null ? prevBonus.toLocaleString() : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasSeeding) {
        secondaryCards.push({
            id: "seeding",
            node: (
                <div
                    key="seeding"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400 border border-teal-100/80 dark:border-teal-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Seeding
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${seedingDelta.isPositive
                                    ? "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 ring-1 ring-teal-600/20 dark:ring-teal-500/30"
                                    : seedingDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {seedingDelta.isPositive && "↑"}
                            {seedingDelta.isNegative && "↓"}
                            {seedingDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentSeeding != null ? `${currentSeeding.toLocaleString()} torrents` : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevSeeding != null ? `${prevSeeding.toLocaleString()} torrents` : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasSeedsize) {
        secondaryCards.push({
            id: "seedsize",
            node: (
                <div
                    key="seedsize"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 border border-cyan-100/80 dark:border-cyan-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Seed Size
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${seedsizeDelta.isPositive
                                    ? "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-400 ring-1 ring-cyan-600/20 dark:ring-cyan-500/30"
                                    : seedsizeDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {seedsizeDelta.isPositive && "↑"}
                            {seedsizeDelta.isNegative && "↓"}
                            {seedsizeDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentSeedsize != null ? bytesToString(currentSeedsize, settings.unitSystem) : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevSeedsize != null ? bytesToString(prevSeedsize, settings.unitSystem) : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasUploads) {
        secondaryCards.push({
            id: "uploads",
            node: (
                <div
                    key="uploads"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 border border-violet-100/80 dark:border-violet-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.5v-2.25m-9-13.5v12m0-12 4.5 4.5M12 3 7.5 7.5" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Uploads
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${uploadsDelta.isPositive
                                    ? "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400 ring-1 ring-violet-600/20 dark:ring-violet-500/30"
                                    : uploadsDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {uploadsDelta.isPositive && "↑"}
                            {uploadsDelta.isNegative && "↓"}
                            {uploadsDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentUploads != null ? `${currentUploads.toLocaleString()} torrents` : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevUploads != null ? prevUploads.toLocaleString() : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasSnatched) {
        secondaryCards.push({
            id: "snatched",
            node: (
                <div
                    key="snatched"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-100/80 dark:border-rose-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.5v-2.25M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Snatched
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${snatchedDelta.isPositive
                                    ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                    : snatchedDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {snatchedDelta.isPositive && "↑"}
                            {snatchedDelta.isNegative && "↓"}
                            {snatchedDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentSnatched != null ? `${currentSnatched.toLocaleString()} torrents` : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevSnatched != null ? prevSnatched.toLocaleString() : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasTokens) {
        secondaryCards.push({
            id: "tokens",
            node: (
                <div
                    key="tokens"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-100/80 dark:border-amber-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 6v.75m0 3v.75m0 3v.75m0 3V18m-9-5.25h5.25M7.5 15h3M3.375 5.25c-.621 0-1.125.504-1.125 1.125v3.026a2.999 2.999 0 0 1 0 5.198v3.026c0 .621.504 1.125 1.125 1.125h17.25c.621 0 1.125-.504 1.125-1.125v-3.026a2.999 2.999 0 0 1 0-5.198V6.375c0-.621-.504-1.125-1.125-1.125H3.375Z" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Tokens
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${tokensDelta.isPositive
                                    ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30"
                                    : tokensDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {tokensDelta.isPositive && "↑"}
                            {tokensDelta.isNegative && "↓"}
                            {tokensDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentTokens != null ? `${currentTokens.toLocaleString()} tokens` : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevTokens != null ? prevTokens.toLocaleString() : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasRequiredRatio) {
        secondaryCards.push({
            id: "required_ratio",
            node: (
                <div
                    key="required_ratio"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border border-rose-100/80 dark:border-rose-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0 0 12 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 0 1-2.031.352 5.988 5.988 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971Zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0 2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 0 1-2.031.352 5.989 5.989 0 0 1-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971Z" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Req. Ratio
                            </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                            {currentRequiredRatio != null && (
                                <span
                                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                        currentRatioNum >= currentRequiredRatio
                                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                            : "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                    }`}
                                >
                                    {currentRatioNum >= currentRequiredRatio ? "✓ OK" : "⚠ Below"}
                                </span>
                            )}
                            {prevRequiredRatio != null && !requiredRatioDelta.isZero && (
                                <span
                                    className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[10px] font-semibold ${
                                        requiredRatioDelta.isPositive
                                            ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                            : "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                    }`}
                                >
                                    {requiredRatioDelta.text}
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none">
                            {currentRequiredRatio != null ? currentRequiredRatio.toFixed(2) : "—"}
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                            Prev: {prevRequiredRatio != null ? prevRequiredRatio.toFixed(2) : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    if (hasAvgSeedtime) {
        secondaryCards.push({
            id: "average_seedtime",
            node: (
                <div
                    key="average_seedtime"
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400 border border-violet-100/80 dark:border-violet-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                                Avg Seedtime
                            </span>
                        </div>
                        <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0 ${avgSeedtimeDelta.isPositive
                                    ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                    : avgSeedtimeDelta.isNegative
                                        ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                }`}
                        >
                            {avgSeedtimeDelta.isPositive && "↑"}
                            {avgSeedtimeDelta.isNegative && "↓"}
                            {avgSeedtimeDelta.text}
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span
                            className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none"
                            title={formatDetailedDuration(currentAvgSeedtime)}
                        >
                            {currentAvgSeedtime != null ? formatDuration(currentAvgSeedtime) : "—"}
                        </span>
                        <span
                            className="text-[11px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap"
                            title={formatDetailedDuration(prevAvgSeedtime)}
                        >
                            Prev: {prevAvgSeedtime != null ? formatDuration(prevAvgSeedtime) : "—"}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    // 3. Custom Metrics (from tracker definition & scraped stats)
    const customMetricDefs: Record<string, string> = {
        ...(tracker?.definition?.custom_metrics || {}),
    }

    if (tracker?.definition?.response?.custom) {
        for (const cf of tracker.definition.response.custom) {
            if (cf.key && !customMetricDefs[cf.key]) {
                customMetricDefs[cf.key] = cf.type
            }
        }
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

    const scrapedCustomMetrics = customMetrics

    // Unique keys from both definition and scraped stats
    const allCustomKeys = Array.from(
        new Set([...Object.keys(customMetricDefs), ...Object.keys(scrapedCustomMetrics)])
    )

    for (const key of allCustomKeys) {
        const defType = customMetricDefs[key]
        const rawValue = scrapedCustomMetrics[key]
        const formatted = formatCustomMetricValue(rawValue, defType, settings.unitSystem)
        const title = formatMetricTitle(key)

        secondaryCards.push({
            id: `custom_${key}`,
            node: (
                <div
                    key={`custom_${key}`}
                    className="flex-1 min-w-[200px] bg-slate-50/70 hover:bg-white dark:bg-slate-900/60 dark:hover:bg-slate-800 border border-slate-200/70 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 rounded-xl p-3 shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between gap-1.5"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <div className="w-6 h-6 rounded-lg bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-100/80 dark:border-purple-900/40 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
                                </svg>
                            </div>
                            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate" title={key}>
                                {title}
                            </span>
                        </div>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 ring-1 ring-purple-600/20 dark:ring-purple-500/30 shrink-0">
                            Custom
                        </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pl-0.5">
                        <span className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight leading-none truncate">
                            {formatted}
                        </span>
                    </div>
                </div>
            ),
        })
    }

    const secondaryRows = (() => {
        const n = secondaryCards.length
        if (n <= 0) return []
        if (n <= 3) return [secondaryCards]
        const numRows = Math.ceil(n / 3)
        const remainder = n % 3
        let rowSizes: number[]
        if (remainder === 1) {
            // Avoid 1 on a row: e.g. 4 -> [2, 2]; 7 -> [3, 2, 2]; 10 -> [3, 3, 2, 2]
            rowSizes = []
            for (let i = 0; i < numRows - 2; i++) {
                rowSizes.push(3)
            }
            rowSizes.push(2, 2)
        } else if (remainder === 2) {
            // e.g. 5 -> [3, 2]; 8 -> [3, 3, 2]
            rowSizes = []
            for (let i = 0; i < numRows - 1; i++) {
                rowSizes.push(3)
            }
            rowSizes.push(2)
        } else {
            // remainder === 0: e.g. 6 -> [3, 3]; 9 -> [3, 3, 3]
            rowSizes = Array(numRows).fill(3)
        }

        const rows: (typeof secondaryCards)[] = []
        let currentIdx = 0
        for (const size of rowSizes) {
            rows.push(secondaryCards.slice(currentIdx, currentIdx + size))
            currentIdx += size
        }
        return rows
    })()

    const hasActivityData = hasSeeding || hasUploads || hasSnatched || hasTokens

    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            {/* Back Navigation Link */}
            <div>
                <Link
                    to="/"
                    className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors group"
                >
                    <span className="transition-transform group-hover:-translate-x-1">←</span>
                    Back to Dashboard
                </Link>
            </div>

            {/* Header Hero Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-7 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
                <div className="flex items-start gap-4 min-w-0">
                    {/* Brand / Logo Avatar matching TrackerCard */}
                    <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="lg" variant="blue" />

                    {/* Name, URL, then tags on their own row so they never squeeze the name */}
                    <div className="min-w-0 space-y-1">
                        {/* Baseline alignment sits the icon on the same line as the letters, which holds
                            for any font; centring depends on where the font places glyphs in the line box. */}
                        <div className="flex items-baseline gap-2 min-w-0">
                            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                                {tracker.name}
                            </h1>
                            <TrackerWarningButton
                                tracker={tracker}
                                sources={sources}
                                onManage={() => setEditTab("sources")}
                                size="lg"
                                // An icon-only button's baseline is its bottom edge; shifting by its
                                // 2px padding puts the icon itself on the text baseline.
                                className="translate-y-0.5"
                            />
                        </div>

                        <div className="flex items-center gap-2">
                            <a
                                href={tracker.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                            >
                                <span className="truncate max-w-[240px] sm:max-w-md">{tracker.url}</span>
                                <span className="text-xs">↗</span>
                            </a>
                        </div>

                        <TrackerTags tracker={tracker} sources={sources} className="pt-1.5" />
                    </div>
                </div>

                {/* Header Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                    {hasUserscript(tracker.slug) && (
                        <button
                            type="button"
                            onClick={handleOpenUserscript}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 hover:text-emerald-800 dark:hover:text-emerald-300 transition-all shadow-2xs cursor-pointer"
                            title="Open browser userscript"
                        >
                            <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
                            </svg>
                            <span>Userscript</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setEditTab("details")}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-all shadow-2xs cursor-pointer"
                    >
                        <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
                        </svg>
                        <span>Edit Tracker</span>
                    </button>
                    {canSync && (
                        <div className="relative">
                            <button
                                type="button"
                                onClick={syncSources}
                                disabled={isSyncingSources}
                                title="Fetch new data from this tracker's API and qui sources"
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                            >
                                <span className={`inline-flex ${isSyncingSources ? "text-blue-600 dark:text-blue-400 animate-pulse" : "text-slate-500 dark:text-slate-400"}`}>
                                    <SyncIcon />
                                </span>
                                <span>{isSyncingSources ? "Syncing..." : sourceSyncFeedback === "Synced" ? "Synced" : "Sync"}</span>
                            </button>
                            {/* Failures show here once there's data; before that the banner below says it. */}
                            {hasData && sourceSyncFeedback && sourceSyncFeedback !== "Synced" && (
                                <div className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 text-rose-300 text-[11px] font-medium rounded-lg shadow-md border border-slate-800 dark:border-slate-700 w-max max-w-xs">
                                    {sourceSyncFeedback}
                                </div>
                            )}
                        </div>
                    )}
                    <RefreshButton onClick={handleRefresh} busy={isRefreshingAll} what="this tracker's data" />
                </div>
            </div>


            {/* No Data Yet: explains why the page is empty and offers the next step */}
            {!hasData && (
                <div className="bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                            </svg>
                        </div>
                        <p className="text-xs text-blue-900 dark:text-blue-200 leading-relaxed">
                            {sources.length === 0
                                ? "No data yet. This tracker has no data sources enabled, so nothing is being collected."
                                : canSync
                                ? "No data yet. Sync now to fetch the first data point, or wait for the next scheduled sync."
                                : "No data yet. Data will appear once the userscript sends it while you browse the tracker."}
                            {sourceSyncFeedback && sourceSyncFeedback !== "Synced" && (
                                <span className="block mt-1 text-rose-700 dark:text-rose-300 font-semibold">{sourceSyncFeedback}</span>
                            )}
                        </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                        {sources.length === 0 && (
                            <button
                                type="button"
                                onClick={() => setEditTab("sources")}
                                className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
                            >
                                Set Up Sources
                            </button>
                        )}
                        {canSync && (
                            <button
                                type="button"
                                onClick={syncSources}
                                disabled={isSyncingSources}
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
                            >
                                <span className={`inline-flex ${isSyncingSources ? "animate-pulse" : ""}`}>
                                    <SyncIcon />
                                </span>
                                {isSyncingSources ? "Syncing..." : "Sync Now"}
                            </button>
                        )}
                        {sources.some((s) => s.source === "userscript") && hasUserscript(tracker.slug) && (
                            <button
                                type="button"
                                onClick={handleOpenUserscript}
                                className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
                            >
                                <span>Open Userscript</span>
                                <span className="text-xs">↗</span>
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* Performance Stats Section */}
            <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
                    <div className="flex items-center gap-2">
                        <h2 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                            Performance Metrics
                        </h2>
                        {hasData && stats.start && stats.end && (
                            <span className="text-xs text-slate-400 dark:text-slate-500 hidden md:inline">
                                ({formatDate(stats.start)} – {formatDate(stats.end)})
                            </span>
                        )}
                    </div>

                    {/* Overview Stats Range Pill Selector */}
                    <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs self-start sm:self-auto">
                        {overviewRangeOptions.map((opt) => {
                            const isActive = overviewRange === opt.value
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => handleOverviewRangeChange(opt.value)}
                                    title={opt.title}
                                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${isActive
                                            ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-slate-700"
                                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                        }`}
                                >
                                    {opt.label}
                                </button>
                            )
                        })}
                    </div>
                </div>

                {/* 1. Key Performance Metrics (Always 4-wide on desktop, prominent Hero cards) */}
                <div className={`grid grid-cols-2 lg:grid-cols-4 gap-4 transition-opacity duration-150 ${isLoading ? "opacity-60" : "opacity-100"}`}>
                    {/* 1. Upload */}
                    <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 pt-5.5 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 flex flex-col justify-between space-y-3">
                        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                Upload
                            </span>
                            <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18" />
                                </svg>
                            </div>
                        </div>

                        <div>
                            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                                {currentUpload != null ? bytesToString(currentUpload, settings.unitSystem) : "—"}
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${uploadDelta.isPositive
                                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                            : uploadDelta.isNegative
                                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                        }`}
                                >
                                    {uploadDelta.isPositive && "↑"}
                                    {uploadDelta.isNegative && "↓"}
                                    {uploadDelta.text}
                                </span>
                                <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                    Prev: {prevUpload != null ? bytesToString(prevUpload, settings.unitSystem) : "—"}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 2. Download */}
                    <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 pt-5.5 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 flex flex-col justify-between space-y-3">
                        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 to-blue-500" />
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                Download
                            </span>
                            <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50 flex items-center justify-center shrink-0 shadow-2xs">
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3" />
                                </svg>
                            </div>
                        </div>

                        <div>
                            <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                                {currentDownload != null ? bytesToString(currentDownload, settings.unitSystem) : "—"}
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${downloadDelta.isPositive
                                            ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30"
                                            : downloadDelta.isNegative
                                                ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                        }`}
                                >
                                    {downloadDelta.isPositive && "↑"}
                                    {downloadDelta.isNegative && "↓"}
                                    {downloadDelta.text}
                                </span>
                                <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                    Prev: {prevDownload != null ? bytesToString(prevDownload, settings.unitSystem) : "—"}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 3. Buffer */}
                    <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 pt-5.5 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 flex flex-col justify-between space-y-3">
                        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-sky-500 to-cyan-400" />
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider truncate" title="Buffer">
                                Buffer
                            </span>
                            <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs ${displayBufferBytes != null && displayBufferBytes >= 0
                                        ? "bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 border-sky-100 dark:border-sky-900/50"
                                        : "bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-100 dark:border-rose-900/50"
                                    }`}
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                                </svg>
                            </div>
                        </div>

                        <div>
                            <div
                                className={`text-2xl sm:text-3xl font-black tracking-tight ${displayBufferBytes != null && displayBufferBytes > 0
                                        ? "text-slate-900 dark:text-slate-100"
                                        : displayBufferBytes === 0
                                            ? "text-slate-700 dark:text-slate-300"
                                            : displayBufferBytes != null
                                                ? "text-rose-600 dark:text-rose-400"
                                                : "text-slate-400 dark:text-slate-500"
                                    }`}
                            >
                                {formatBuffer(displayBufferBytes)}
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${bufferDelta.isPositive
                                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                            : bufferDelta.isNegative
                                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                        }`}
                                >
                                    {bufferDelta.isPositive && "↑"}
                                    {bufferDelta.isNegative && "↓"}
                                    {bufferDelta.text}
                                </span>
                                <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                    Prev: {formatBuffer(displayPrevBufferBytes)}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* 4. Ratio */}
                    <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 pt-5.5 shadow-xs hover:shadow-md hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-200 flex flex-col justify-between space-y-3">
                        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-purple-500 to-pink-500" />
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                Ratio
                            </span>
                            <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs ${currentRatioNum !== null && (currentRatioNum >= 1 || currentRatioNum === Infinity)
                                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-100 dark:border-emerald-900/50"
                                        : "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-100 dark:border-amber-900/50"
                                    }`}
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v17.25m0 0c-1.472 0-2.882.265-4.185.75M12 20.25c1.472 0 2.882.265 4.185.75M18.75 4.97A48.416 48.416 0 0012 4.5c-2.291 0-4.545.16-6.75.47m13.5 0c1.01.143 2.01.317 3 .52m-3-.52l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.988 5.988 0 01-2.031.352 5.988 5.988 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L18.75 4.971zm-16.5.52c.99-.203 1.99-.377 3-.52m0 0l2.62 10.726c.122.499-.106 1.028-.589 1.202a5.989 5.989 0 01-2.031.352 5.989 5.989 0 01-2.031-.352c-.483-.174-.711-.703-.59-1.202L5.25 4.971z" />
                                </svg>
                            </div>
                        </div>

                        <div>
                            <div
                                className={`text-2xl sm:text-3xl font-black tracking-tight ${currentRatioNum !== null && (currentRatioNum >= 1 || currentRatioNum === Infinity)
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : currentRatioNum !== null
                                            ? "text-amber-600 dark:text-amber-400"
                                            : "text-slate-400 dark:text-slate-500"
                                    }`}
                            >
                                {currentRatioStr}
                            </div>

                            <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                                <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${deltaRatio !== null && deltaRatio > 0
                                            ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                                            : deltaRatio !== null && deltaRatio < 0
                                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30"
                                                : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                        }`}
                                >
                                    {deltaRatio === null && "—"}
                                    {deltaRatio !== null && deltaRatio > 0 && `↑ +${deltaRatio.toFixed(2)}`}
                                    {deltaRatio !== null && deltaRatio < 0 && `↓ ${deltaRatio.toFixed(2)}`}
                                    {deltaRatio === 0 && "±0.00"}
                                </span>
                                <span className="text-xs text-slate-400 dark:text-slate-500 whitespace-nowrap">
                                    Prev: {prevRatioStr}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* 2. Additional / Secondary Metrics (Balanced, 2-Line Mini Cards) */}
                {secondaryCards.length > 0 && (
                    <div className="space-y-2 pt-1">
                        <div className="flex items-center gap-2 px-0.5">
                            <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                Additional Tracker Metrics
                            </span>
                            <div className="h-px bg-slate-200/80 dark:bg-slate-800 flex-1" />
                            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                                {secondaryCards.length} {secondaryCards.length === 1 ? "metric" : "metrics"}
                            </span>
                        </div>

                        <div className={`space-y-2.5 transition-opacity duration-150 ${isLoading ? "opacity-60" : "opacity-100"}`}>
                            {secondaryRows.map((rowCards, rIdx) => (
                                <div
                                    key={rIdx}
                                    className={`flex flex-col sm:flex-row gap-2.5 ${secondaryCards.length === 1 ? "max-w-md" : "w-full"}`}
                                >
                                    {rowCards.map((c) => c.node)}
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>

            {/* Dedicated Bonus Points Section (renders when bonus_conversion is configured) */}
            <BonusPointsSection
                tracker={tracker}
                stats={stats}
                currentUpload={currentUpload}
                currentDownload={currentDownload}
                currentBufferBytes={currentBufferBytes}
                currentBonus={currentBonus}
                prevBonus={prevBonus}
                bonusDelta={bonusDelta}
                isLoading={isLoading}
            />

            {/* Dedicated User Group Progression Section (renders when user_groups or milestones are configured) */}
            <div ref={progressionSectionRef}>
                <UserGroupProgressionSection
                    tracker={tracker}
                    stats={stats}
                    currentUpload={currentUpload}
                    currentDownload={currentDownload}
                    currentRatio={currentRatioNum}
                    currentSeedsize={currentSeedsize}
                    currentAvgSeedtime={currentAvgSeedtime}
                    currentBonus={currentBonus}
                    currentUploads={currentUploads}
                    customMetrics={customMetrics}
                    isLoading={isLoading}
                    initialExpanded={activeTab === "progression"}
                />
            </div>

            {/* Traffic History Chart */}
            <GraphContainer
                title="Traffic Graph"
                subtitle={`${formatDate(graphFrom, true)} – ${formatDate(graphTo, true)}`}
                isLoading={isChartLoading}
                isEmpty={!chartData || chartData.length === 0}
                emptyMessage="No historical data points recorded for this tracker in the selected time range."
                error={chartError}
                onRetry={refetchChart}
                headerActions={
                    <div className="flex items-center gap-3">
                        {/* 1. Zoom / Scale Mode Switcher */}
                        <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
                            <button
                                type="button"
                                onClick={() => setIsZoomed(true)}
                                title="Scale Y-axis dynamically to fit data min/max"
                                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${isZoomed
                                        ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                    }`}
                            >
                                Fit Scale
                            </button>
                            <button
                                type="button"
                                onClick={() => setIsZoomed(false)}
                                title="Scale Y-axis starting from zero baseline"
                                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${!isZoomed
                                        ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                        : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                    }`}
                            >
                                Zero Base
                            </button>
                        </div>

                        {/* 2. Graph Range Selector */}
                        <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
                            {GRAPH_RANGE_OPTIONS.map((opt) => {
                                const isActive = graphRange === opt.value
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => {
                                            setTimeAnchor(Date.now())
                                            setGraphRange(opt.value)
                                        }}
                                        title={opt.title}
                                        className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${isActive
                                                ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                                : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                            }`}
                                    >
                                        {opt.label}
                                    </button>
                                )
                            })}
                        </div>
                    </div>
                }
                subHeader={
                    <div className="bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {/* Metric Toggles */}
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setShowUpload((prev) => !prev)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showUpload
                                        ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30 shadow-2xs"
                                        : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                    }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${showUpload ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                Upload
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowDownload((prev) => !prev)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showDownload
                                        ? "bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400 ring-1 ring-indigo-600/20 dark:ring-indigo-500/30 shadow-2xs"
                                        : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                    }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${showDownload ? "bg-indigo-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                Download
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowBuffer((prev) => !prev)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showBuffer
                                        ? "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 ring-1 ring-sky-600/20 dark:ring-sky-500/30 shadow-2xs"
                                        : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                    }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${showBuffer ? "bg-sky-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                Buffer
                            </button>
                            {hasBonusConversion && settings.combineBonusAndBuffer && (
                                <button
                                    type="button"
                                    onClick={() => setShowRawBuffer((prev) => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showRawBuffer
                                            ? "bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-400 ring-1 ring-sky-600/20 dark:ring-sky-500/30 shadow-2xs"
                                            : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                        }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${showRawBuffer ? "bg-sky-600" : "bg-slate-300 dark:bg-slate-600"}`} />
                                    Raw Buffer
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowRatio((prev) => !prev)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showRatio
                                        ? "bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-400 ring-1 ring-purple-600/20 dark:ring-purple-500/30 shadow-2xs"
                                        : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                    }`}
                            >
                                <span className={`w-2 h-2 rounded-full ${showRatio ? "bg-purple-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                Ratio
                            </button>
                            {hasBonus && (
                                <button
                                    type="button"
                                    onClick={() => setShowBonusPoints((prev) => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showBonusPoints
                                            ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30 shadow-2xs"
                                            : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                        }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${showBonusPoints ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                    Bonus Points
                                </button>
                            )}
                            {hasSeedsize && (
                                <button
                                    type="button"
                                    onClick={() => setShowSeedsize((prev) => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showSeedsize
                                            ? "bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-400 ring-1 ring-cyan-600/20 dark:ring-cyan-500/30 shadow-2xs"
                                            : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                        }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${showSeedsize ? "bg-cyan-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                    Seed Size
                                </button>
                            )}
                            {hasRequiredRatio && (
                                <button
                                    type="button"
                                    onClick={() => setShowRequiredRatio((prev) => !prev)}
                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showRequiredRatio
                                            ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30 shadow-2xs"
                                            : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                        }`}
                                >
                                    <span className={`w-2 h-2 rounded-full ${showRequiredRatio ? "bg-rose-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                    Required Ratio
                                </button>
                            )}
                        </div>

                        {(() => {
                            const hasTrafficSelected = Boolean(showUpload || showDownload || showBuffer || showRawBuffer || showRatio || showBonusPoints || showSeedsize || showRequiredRatio)
                            return (
                                <button
                                    type="button"
                                    disabled={!hasTrafficSelected}
                                    onClick={() => {
                                        setShowUpload(false)
                                        setShowDownload(false)
                                        setShowBuffer(false)
                                        setShowRawBuffer(false)
                                        setShowRatio(false)
                                        setShowBonusPoints(false)
                                        setShowSeedsize(false)
                                        setShowRequiredRatio(false)
                                    }}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors self-start sm:self-auto shrink-0 ${
                                        hasTrafficSelected
                                            ? "text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer"
                                            : "text-slate-300 dark:text-slate-700 cursor-not-allowed"
                                    }`}
                                    title="Clear all selected metrics"
                                >
                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                    Clear
                                </button>
                            )
                        })()}
                    </div>
                }
            >
                <LineChart
                    data={chartData}
                    bonusConversion={tracker.definition?.bonus_conversion}
                    isZoomed={isZoomed}
                    showUpload={showUpload}
                    showDownload={showDownload}
                    showBuffer={showBuffer}
                    showRawBuffer={showRawBuffer}
                    showRatio={showRatio}
                    showBonusPoints={showBonusPoints}
                    showSeedsize={showSeedsize}
                    showRequiredRatio={showRequiredRatio}
                    onPointClick={handlePointClick}
                />
            </GraphContainer>

            {/* Activity History Chart */}
            {hasActivityData && (
                <GraphContainer
                    title="Activity Graph"
                    subtitle={`${formatDate(activityGraphFrom, true)} – ${formatDate(activityGraphTo, true)}`}
                    isLoading={isActivityChartLoading}
                    isEmpty={!activityChartData || activityChartData.length === 0}
                    emptyMessage="No historical torrent activity data points recorded for this tracker in the selected time range."
                    error={activityChartError}
                    onRetry={refetchActivityChart}
                    headerActions={
                        <div className="flex items-center gap-3">
                            {/* 1. Zoom / Scale Mode Switcher */}
                            <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
                                <button
                                    type="button"
                                    onClick={() => setIsActivityZoomed(true)}
                                    title="Scale Y-axis dynamically to fit data min/max"
                                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${isActivityZoomed
                                            ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                        }`}
                                >
                                    Fit Scale
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsActivityZoomed(false)}
                                    title="Scale Y-axis starting from zero baseline"
                                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${!isActivityZoomed
                                            ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                            : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                        }`}
                                >
                                    Zero Base
                                </button>
                            </div>

                            {/* 2. Graph Range Selector */}
                            <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
                                {GRAPH_RANGE_OPTIONS.map((opt) => {
                                    const isActive = activityGraphRange === opt.value
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => {
                                                setTimeAnchor(Date.now())
                                                setActivityGraphRange(opt.value)
                                            }}
                                            title={opt.title}
                                            className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${isActive
                                                    ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                                }`}
                                        >
                                            {opt.label}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                    }
                    subHeader={
                        <div className="bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            {/* Metric Toggles */}
                            <div className="flex flex-wrap items-center gap-1.5">
                                {hasSeeding && (
                                    <button
                                        type="button"
                                        onClick={() => setShowSeeding((prev) => !prev)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showSeeding
                                                ? "bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400 ring-1 ring-teal-600/20 dark:ring-teal-500/30 shadow-2xs"
                                                : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                            }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${showSeeding ? "bg-teal-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                        Seeding Torrents
                                    </button>
                                )}
                                {hasUploads && (
                                    <button
                                        type="button"
                                        onClick={() => setShowUploads((prev) => !prev)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showUploads
                                                ? "bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-400 ring-1 ring-violet-600/20 dark:ring-violet-500/30 shadow-2xs"
                                                : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                            }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${showUploads ? "bg-violet-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                        Uploads
                                    </button>
                                )}
                                {hasSnatched && (
                                    <button
                                        type="button"
                                        onClick={() => setShowSnatched((prev) => !prev)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showSnatched
                                                ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 ring-1 ring-rose-600/20 dark:ring-rose-500/30 shadow-2xs"
                                                : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                            }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${showSnatched ? "bg-rose-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                        Snatched
                                    </button>
                                )}
                                {hasTokens && (
                                    <button
                                        type="button"
                                        onClick={() => setShowTokens((prev) => !prev)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer ${showTokens
                                                ? "bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 ring-1 ring-amber-600/20 dark:ring-amber-500/30 shadow-2xs"
                                                : "text-slate-400 dark:text-slate-400 bg-white/60 dark:bg-slate-800/60 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200/60 dark:border-slate-700/60"
                                            }`}
                                    >
                                        <span className={`w-2 h-2 rounded-full ${showTokens ? "bg-amber-500" : "bg-slate-300 dark:bg-slate-600"}`} />
                                        Tokens
                                    </button>
                                )}
                            </div>

                            {(() => {
                                const hasActivitySelected = Boolean(showSeeding || showUploads || showSnatched || showTokens)
                                return (
                                    <button
                                        type="button"
                                        disabled={!hasActivitySelected}
                                        onClick={() => {
                                            setShowSeeding(false)
                                            setShowUploads(false)
                                            setShowSnatched(false)
                                            setShowTokens(false)
                                        }}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors self-start sm:self-auto shrink-0 ${
                                            hasActivitySelected
                                                ? "text-slate-400 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 cursor-pointer"
                                                : "text-slate-300 dark:text-slate-700 cursor-not-allowed"
                                        }`}
                                        title="Clear all selected metrics"
                                    >
                                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                        </svg>
                                        Clear
                                    </button>
                                )
                            })()}
                        </div>
                    }
                >
                    <ActivityChart
                        data={activityChartData}
                        isZoomed={isActivityZoomed}
                        showSeeding={showSeeding}
                        showUploads={showUploads}
                        showSnatched={showSnatched}
                        showTokens={showTokens}
                        onPointClick={handlePointClick}
                    />
                </GraphContainer>
            )}

            {/* Tracker Automations */}
            <TrackerAutomationsSection
                trackerId={tracker.id}
                trackerName={tracker.name}
            />

            {/* Tracker Actions */}
            <TrackerActionsSection
                trackerId={tracker.id}
                trackerName={tracker.name}
                isActive={tracker.is_active}
            />

            {/* Prowlarr Indexers */}
            <TrackerProwlarrSection
                trackerId={tracker.id}
                trackerName={tracker.name}
                trackerUrl={tracker.url}
            />

            {/* qui Client Stats */}
            <TrackerQuiSection
                trackerId={tracker.id}
                trackerName={tracker.name}
                trackerUrl={tracker.url}
                onSourceChange={() => refetch(true)}
            />

            {/* Tracker Details / Metadata Card */}
            <SectionCard
                title="Tracker Information"
                icon={
                    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                    </svg>
                }
            >
                <div className="flex flex-col sm:flex-row gap-4">

                    {/* Joined */}
                    <div className="flex-1 min-w-0 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-4 border border-slate-100/80 dark:border-slate-800/80">
                        <span className="text-xs font-medium text-slate-400 dark:text-slate-400 block mb-1">Joined Date</span>
                        <DualDate date={tracker.join_date} timeFormat={settings.timeFormat} includeTime={false} empty="—" />
                    </div>

                    {/* Last sync per enabled source, or one overall box when none are enabled */}
                    {sources.length === 0 ? (
                        <div className="flex-1 min-w-0 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-4 border border-slate-100/80 dark:border-slate-800/80">
                            <span className="text-xs font-medium text-slate-400 dark:text-slate-400 block mb-1">Last Synced</span>
                            <DualDate date={hasData ? tracker.last_sync : null} timeFormat={settings.timeFormat} empty="No data yet" />
                        </div>
                    ) : (
                        DATA_SOURCES.flatMap((name) => sources.filter((s) => s.source === name)).map((s) => (
                            <div
                                key={s.source}
                                className="flex-1 min-w-0 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl p-4 border border-slate-100/80 dark:border-slate-800/80"
                            >
                                <span className="text-xs font-medium text-slate-400 dark:text-slate-400 block mb-1">
                                    {LAST_SYNC_LABELS[s.source]}
                                </span>
                                <DualDate date={s.last_sync} timeFormat={settings.timeFormat} empty="No data yet" />
                            </div>
                        ))
                    )}
                </div>
            </SectionCard>

            {/* Edit Drawer */}
            <TrackerEditDrawer
                tracker={editTab ? tracker : null}
                initialTab={editTab ?? undefined}
                onClose={closeEdit}
                onSaved={() => refetch(true)}
            />

            {/* Userscript Modal */}
            <UserscriptDrawer {...userscript.drawerProps} />
        </div>
    )
}



function TrackerDetailSkeleton() {
    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 animate-pulse">
            {/* Back Button Skeleton */}
            <div className="h-4 w-32 bg-slate-200 dark:bg-slate-800 rounded"></div>

            {/* Header Skeleton */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0"></div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-3">
                            <div className="h-7 w-40 bg-slate-200 dark:bg-slate-800 rounded-md"></div>
                            <div className="h-6 w-18 bg-slate-100 dark:bg-slate-800/60 rounded-full"></div>
                        </div>
                        <div className="h-4 w-48 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <div className="h-8 w-24 bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
                    <div className="h-8 w-28 bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
                </div>
            </div>

            {/* Stats Grid Skeleton */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                {[1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-3">
                        <div className="flex justify-between items-center">
                            <div className="h-3 w-16 bg-slate-200 dark:bg-slate-800 rounded"></div>
                            <div className="w-5 h-5 bg-slate-100 dark:bg-slate-800/60 rounded-full"></div>
                        </div>
                        <div className="h-7 w-28 bg-slate-200 dark:bg-slate-800 rounded-md"></div>
                        <div className="h-5 w-20 bg-slate-100 dark:bg-slate-800/60 rounded-md"></div>
                        <div className="h-3 w-24 bg-slate-100 dark:bg-slate-800/60 rounded"></div>
                    </div>
                ))}
            </div>

            {/* Info Card Skeleton */}
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="h-4 w-36 bg-slate-200 dark:bg-slate-800 rounded"></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[1, 2].map((i) => (
                        <div key={i} className="h-16 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-100 dark:border-slate-800"></div>
                    ))}
                </div>
            </div>
        </div>
    )
}

function TrackerLoadError({ message, onRetry }: { message?: string; onRetry: () => void }) {
    return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-100 dark:border-rose-900/40 p-8 sm:p-10 text-center shadow-sm max-w-lg mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-100 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-5 shadow-2xs">
                    <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                    </svg>
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">Failed to Load Tracker</h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
                    {message || "An unexpected error occurred while communicating with the tracker service."}
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                        type="button"
                        onClick={onRetry}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl transition-all shadow-xs cursor-pointer"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                        </svg>
                        Try Again
                    </button>
                    <Link
                        to="/"
                        className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 active:bg-slate-300 rounded-xl transition-all"
                    >
                        Back to Dashboard
                    </Link>
                </div>
            </div>
        </div>
    )
}
