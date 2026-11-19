import { usePreviousDataDim } from "../../hooks/usePreviousDataDim";
import { queries } from "../../api/queries";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
    ResponsiveContainer,
    Area,
    BarChart,
    Bar,
    Brush,
    ComposedChart,
    Cell,
    LineChart,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine,
} from "recharts";
import type { BonusConversionTarget, QueryRange, Stats, TrackerWithStats } from "../../types/tracker";
import { useUrlState } from "../../hooks/useUrlState";
import { useStoredState } from "../../hooks/useStoredState";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { boolParam, oneOfParam, storageKey } from "../../utils/viewState";
import { useSettings } from "../../context/SettingsContext";
import { trackerColors } from "../../utils/theme";
import { formatDate } from "../../utils/format";
import { DAY_MS, presetRangeDays } from "../../utils/ranges";
import { formatUnitTick, formatUnitValue } from "../../utils/metricFormat";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import {
    bucketStart,
    buildTrendSeries,
    TREND_METRICS,
    trendResolution,
    type TrendMetricKey,
    type TrendResolution,
} from "../../utils/trendSeries";
import { RangePills } from "../common/RangePills";
import { MetricToggle } from "../dashboard/MetricToggle";
import { ChartTooltip, ChartTooltipRow } from "../charts/ChartTooltip";
import { Sparkline } from "../charts/Sparkline";
import { AXIS_PROPS, CHART_AXIS_COLOR, GRID_PROPS } from "../charts/chartTheme";
import { CHIP_CLASS } from "../ui/chipStyles";
import { ErrorBanner } from "../ui/ErrorBanner";
import { SectionCard, SectionEmpty } from "../ui/SectionCard";
import { StatCard } from "../ui/StatCard";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { Link } from "react-router-dom";

interface HistoricalTrendsTabProps {
    trackersWithStats: TrackerWithStats[];
    range?: QueryRange;
    customFrom?: Date;
    customTo?: Date;
}

type ViewMode = "fleet" | "compare";
type DataMode = "change" | "total";

const METRIC_PARAM = oneOfParam<TrendMetricKey>(Object.keys(TREND_METRICS) as TrendMetricKey[]);
const VIEW_PARAM = oneOfParam<ViewMode>(["fleet", "compare"]);
const DATA_PARAM = oneOfParam<DataMode>(["change", "total"]);
const HIDDEN_KEY = storageKey("analytics", "trends_hidden_trackers");
const NO_SLUGS: string[] = [];
const parseSlugs = (v: unknown) => (Array.isArray(v) && v.every((slug) => typeof slug === "string") ? (v as string[]) : undefined);

const VIEW_OPTIONS = [
    { value: "fleet" as const, label: "Fleet", title: "All trackers added together" },
    { value: "compare" as const, label: "Compare", title: "Each tracker separately" },
];
const DATA_OPTIONS = [
    { value: "change" as const, label: "Change", title: "How much it changed in each interval" },
    { value: "total" as const, label: "Total", title: "The value at each point in time" },
];

// The fleet total is drawn in the accent colour; each tracker has its own.
const FLEET_COLOR = "var(--accent)";

const BUCKET_NAMES: Record<TrendResolution, string> = { "1h": "hour", "6h": "6 hours", "1d": "day", "1w": "week", "1m": "month" };

function formatTimeTick(ms: number, resolution: TrendResolution): string {
    const d = new Date(ms);
    if (resolution === "1h" || resolution === "6h") {
        return resolution === "1h"
            ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
            : d.toLocaleDateString(undefined, { weekday: "short", hour: "2-digit" });
    }
    if (resolution === "1m") return d.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

type Row = Record<string, number | null>;

// One feel for every transition on this tab: short, easing out like the
// app's CSS animations. MotionConfig in App.tsx turns them off for anyone
// who asks for reduced motion.
const EASE = [0.16, 1, 0.3, 1] as const;
const FADE = { duration: 0.2, ease: EASE };

// A row that opens and closes smoothly instead of pushing the chart about.
// Spacing goes inside (pad), so it opens and closes with the row. It only
// clips while moving, so rings on the chips inside aren't cut off.
function Collapsible({ show, pad, children }: { show: boolean; pad: string; children: React.ReactNode }) {
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.div
                    initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                    animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                    exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                    transition={FADE}
                >
                    <div className={pad}>{children}</div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

export function HistoricalTrendsTab({ trackersWithStats, range = "1w", customFrom, customTo }: HistoricalTrendsTabProps) {
    const { settings } = useSettings();
    const units = settings.unitSystem;
    const combined = settings.combineBonusAndBuffer;

    const [metricParam, setMetric] = useUrlState("metric", METRIC_PARAM, "upload");
    const [view, setView] = useUrlState("view", VIEW_PARAM, "fleet");
    const [dataMode, setDataMode] = useUrlState("data", DATA_PARAM, "change");
    // Hidden lines are a view preference, like a chart's line toggles.
    const [hiddenSlugs, setHiddenSlugs] = useStoredState(HIDDEN_KEY, NO_SLUGS, parseSlugs);
    const hidden = useMemo(() => new Set(hiddenSlugs), [hiddenSlugs]);
    const [comparePrev, setComparePrev] = useUrlState("prev", boolParam, false);

    // Raw Buffer is only a separate figure when bonus is combined into Buffer.
    const metric: TrendMetricKey = metricParam === "raw_buffer" && !combined ? "buffer" : metricParam;
    const def = TREND_METRICS[metric];
    const isChange = dataMode === "change";

    const metricOptions = useMemo(
        () =>
            (Object.values(TREND_METRICS) as (typeof TREND_METRICS)[TrendMetricKey][])
                .filter((m) => combined || m.key !== "raw_buffer")
                .map((m) => ({
                    value: m.key,
                    label: m.label,
                    title: m.key === "buffer" && combined ? "Upload minus download, plus bonus points as buffer" : m.label,
                })),
        [combined]
    );

    const activeTrackers = useMemo(() => trackersWithStats.filter((t) => t.tracker.is_active), [trackersWithStats]);
    const colorOf = useMemo(() => trackerColors(trackersWithStats.map((t) => t.tracker)), [trackersWithStats]);
    const visible = activeTrackers.filter((t) => !hidden.has(t.tracker.slug));

    // The range being charted. Presets end now; Current has no start.
    const resolution = trendResolution(range, customFrom, customTo);
    const presetDays = presetRangeDays(range);
    const { data: points, isLoading, isPlaceholderData, error, refetch } = useQuery({
        ...queries.analytics.trends({ range, from: customFrom, to: customTo }, resolution),
        // A new range keeps the old chart up until its data lands.
        placeholderData: keepPreviousData,
    });
    const chartDim = usePreviousDataDim(isPlaceholderData);

    // The range whose data the chart is showing. While a new range loads the
    // old chart stays up, so this only moves on once the new data lands, and
    // the chart fades in once rather than on the click and again on arrival.
    const rangeKey = `${range}|${customFrom?.getTime() ?? ""}|${customTo?.getTime() ?? ""}`;
    const [shownRange, setShownRange] = useState(rangeKey);
    if (!isPlaceholderData && shownRange !== rangeKey) setShownRange(rangeKey);

    // A new chart (metric, view, data mode or range) is a fresh element, so
    // it fades in and its series wipe in (chart-reveal in index.css).
    const chartKey = `${metric}|${view}|${dataMode}|${shownRange}`;

    const targets = useMemo(() => {
        const map = new Map<string, BonusConversionTarget>();
        for (const { tracker } of activeTrackers) {
            const target = tracker.definition?.bonus_conversion?.upload;
            if (target) map.set(tracker.slug, target);
        }
        return map;
    }, [activeTrackers]);
    const trackerSlugs = useMemo(() => activeTrackers.map((t) => t.tracker.slug), [activeTrackers]);

    const series = useMemo(() => {
        const baseline = new Map<string, Partial<Stats>>();
        // Current has no start, so there's nothing before the first point.
        if (range !== "all") for (const { tracker, stats } of activeTrackers) if (stats) baseline.set(tracker.slug, stats.previous);
        return buildTrendSeries(points ?? [], trackerSlugs, metric, resolution, baseline, { combineBonusAndBuffer: combined, targets });
    }, [points, activeTrackers, trackerSlugs, metric, resolution, range, combined, targets]);

    // The same length of time just before this range, for the fleet view's
    // comparison line. Current has no length, so it has none.
    const spanMs = customFrom ? (customTo ?? new Date()).getTime() - customFrom.getTime() : presetDays ? presetDays * DAY_MS : null;
    const canComparePrev = spanMs != null && view === "fleet";
    const showPrev = comparePrev && canComparePrev;
    const prevQuery = useQuery({
        ...queries.analytics.trendsPrevious({ range, from: customFrom, to: customTo }, resolution, spanMs ?? 0),
        enabled: showPrev,
        placeholderData: keepPreviousData,
    });
    const prevByBucket = useMemo(() => {
        if (!showPrev || !prevQuery.data) return null;
        const prev = buildTrendSeries(prevQuery.data, trackerSlugs, metric, resolution, new Map(), { combineBonusAndBuffer: combined, targets });
        return new Map(prev.buckets.map((b) => [b.timestamp, b]));
    }, [showPrev, prevQuery.data, trackerSlugs, metric, resolution, combined, targets]);

    const rows: Row[] = useMemo(
        () =>
            series.buckets.map((b) => {
                const row: Row = { t: b.timestamp, fleet: b.fleet, fleetChange: b.fleetChange };
                if (prevByBucket && spanMs != null) {
                    const prev = prevByBucket.get(bucketStart(b.timestamp - spanMs, resolution));
                    row.prev = prev ? (isChange ? prev.fleetChange : prev.fleet) : null;
                }
                for (const [id, v] of b.trackers) {
                    row[`v${id}`] = v.value;
                    row[`c${id}`] = v.change;
                    row[`e${id}`] = v.estimated ? 1 : 0;
                }
                return row;
            }),
        [series, prevByBucket, spanMs, resolution, isChange]
    );

    const fmt = (v: number | null | undefined, signed = isChange) => (v == null ? "—" : formatUnitValue(def.unit, v, units, signed));
    const tick = (v: number) => formatUnitTick(def.unit, v, units);
    const nameOf = (id: string) => activeTrackers.find((t) => t.tracker.slug === id)?.tracker.name ?? `#${id}`;

    // Summary of the fleet figure over the range.
    const summary = useMemo(() => {
        const withFleet = series.buckets.filter((b) => b.fleet != null);
        const changes = series.buckets.filter((b) => b.fleetChange != null);
        if (withFleet.length === 0) return null;
        const total = changes.reduce((s, b) => s + b.fleetChange!, 0);
        const first = series.buckets[0].timestamp;
        const last = series.buckets[series.buckets.length - 1].timestamp;
        const days = presetDays ?? Math.max((last - first) / DAY_MS, 1);
        const best = changes.reduce<(typeof changes)[number] | null>((b, c) => (b == null || c.fleetChange! > b.fleetChange! ? c : b), null);
        const prevTotal = prevByBucket ? [...prevByBucket.values()].reduce((s, b) => s + (b.fleetChange ?? 0), 0) : null;
        return { now: withFleet[withFleet.length - 1].fleet!, total, perDay: total / days, best, prevTotal };
    }, [series, presetDays, prevByBucket]);

    // Totals can be stacked; ratios and averages can't be added up, so
    // their changes stay as lines.
    const stackable = def.fleet === "sum";
    // Biggest contributor over the range at the bottom of every bar.
    const stackOrder = useMemo(() => {
        const total = (id: string) => series.buckets.reduce((s, b) => s + (b.trackers.get(id)?.change ?? 0), 0);
        return [...visible].sort((a, b) => total(b.tracker.slug) - total(a.tracker.slug));
    }, [visible, series]);
    const bucketCount = series.buckets.length;
    // Under half the intervals counts as sparse: its line is mostly bridged.
    const isSparse = (id: string) => bucketCount > 0 && (series.coverage.get(id) ?? 0) / bucketCount < 0.5;

    const toggleTracker = (id: string) =>
        setHiddenSlugs((prev) => {
            if (prev.includes(id)) return prev.filter((x) => x !== id);
            // Keep at least one line on the chart.
            return activeTrackers.length - prev.length > 1 ? [...prev, id] : prev;
        });

    const dateOf = (ms: number) => formatDate(new Date(ms), resolution === "1h" || resolution === "6h");
    const bucketName = BUCKET_NAMES[resolution];
    const notReporting = series.notReporting.map(nameOf);

    // Readings next to a gap get a dot, so it's clear where the dashed
    // bridge between readings starts and ends. Runs of readings don't.
    const gapDot = (key: string, color: string) =>
        function GapDot(props: { cx?: number; cy?: number; index?: number }) {
            const { cx, cy, index = 0 } = props;
            const atGap = rows[index]?.[key] != null && (rows[index - 1]?.[key] == null || rows[index + 1]?.[key] == null);
            if (!atGap || cx == null || cy == null) return <g key={`${key}-${index}`} />;
            return <circle key={`${key}-${index}`} cx={cx} cy={cy} r={2.5} fill={color} />;
        };

    const xAxis = (
        <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v: number) => formatTimeTick(v, resolution)}
            minTickGap={24}
            // Room either side so the first and last bars sit inside the
            // plot instead of over the axis labels.
            padding={{ left: 18, right: 18 }}
            {...AXIS_PROPS}
        />
    );
    // A strip under long charts for zooming into part of the range.
    const brush =
        rows.length > 30 ? (
            <Brush
                dataKey="t"
                height={22}
                travellerWidth={8}
                stroke={CHART_AXIS_COLOR}
                fill="transparent"
                tickFormatter={(v: number) => formatTimeTick(v, resolution)}
            />
        ) : null;
    const prevLine = showPrev ? (
        <Line type="linear" dataKey="prev" stroke={CHART_AXIS_COLOR} strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls isAnimationActive={false} />
    ) : null;
    const yAxis = <YAxis tickFormatter={tick} width={80} domain={["auto", "auto"]} {...AXIS_PROPS} />;

    const fleetTooltip = (
        <Tooltip
            // Clear of the hovered bar: half the widest bar plus a gap.
            offset={24}
            content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Row;
                const bucket = series.buckets.find((b) => b.timestamp === row.t);
                return (
                    <ChartTooltip title={dateOf(row.t!)}>
                        <ChartTooltipRow label={isChange ? `Change this ${bucketName}` : def.label} value={fmt(isChange ? row.fleetChange : row.fleet)} />
                        {!isChange && row.fleetChange != null && <ChartTooltipRow label={`Change this ${bucketName}`} value={fmt(row.fleetChange, true)} />}
                        {showPrev && <ChartTooltipRow label="Same point, period before" color={CHART_AXIS_COLOR} value={fmt(row.prev)} />}
                        {isChange && bucket && bucket.estimated.length > 0 && (
                            <p className="text-3xs text-on-inverse/60 pt-1 max-w-56">
                                Includes an estimated share for {bucket.estimated.map(nameOf).join(", ")}, spread from their next reading
                            </p>
                        )}
                        {!isChange && bucket && bucket.carried.length > 0 && (
                            <p className="text-3xs text-on-inverse/60 pt-1 max-w-56">
                                Last known value used for {bucket.carried.map(nameOf).join(", ")}
                            </p>
                        )}
                    </ChartTooltip>
                );
            }}
        />
    );

    const compareTooltip = (
        <Tooltip
            // Clear of the hovered bar: half the widest bar plus a gap.
            offset={24}
            content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Row;
                const key = isChange ? "c" : "v";
                const entries = visible
                    .map(({ tracker }) => ({ tracker, value: row[`${key}${tracker.slug}`], estimated: isChange && row[`e${tracker.slug}`] === 1 }))
                    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
                const stackedTotal = entries.reduce((sum, e) => sum + (e.value ?? 0), 0);
                return (
                    <ChartTooltip title={dateOf(row.t!)} aside={isChange && stackable ? fmt(stackedTotal) : undefined}>
                        <div className="space-y-1 max-h-56 overflow-y-auto">
                            {entries.map(({ tracker, value, estimated }) => (
                                <ChartTooltipRow
                                    key={tracker.slug}
                                    label={estimated ? `${trackerLabel(tracker)} (estimated)` : trackerLabel(tracker)}
                                    color={colorOf.get(tracker.slug)}
                                    value={value == null ? <span className="font-normal text-fg-muted">no data</span> : fmt(value)}
                                />
                            ))}
                        </div>
                        {entries.some((e) => e.estimated) && (
                            <p className="text-3xs text-on-inverse/60 pt-1 max-w-56">Estimated shares are spread evenly from the tracker's next reading</p>
                        )}
                    </ChartTooltip>
                );
            }}
        />
    );

    let chart: React.ReactNode;
    if (view === "compare" && isChange && stackable) {
        // Each bar split into one chunk per tracker; estimated chunks are lighter.
        chart = (
            <BarChart data={rows} stackOffset="sign" margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <ReferenceLine y={0} stroke={CHART_AXIS_COLOR} opacity={0.6} />
                {xAxis}
                {yAxis}
                {compareTooltip}
                {stackOrder.map(({ tracker }) => {
                    const color = colorOf.get(tracker.slug)!;
                    return (
                        <Bar key={tracker.slug} dataKey={`c${tracker.slug}`} stackId="trackers" fill={color} maxBarSize={28} isAnimationActive={false}>
                            {rows.map((r) => (
                                <Cell key={r.t} fill={color} fillOpacity={r[`e${tracker.slug}`] === 1 ? 0.4 : 1} />
                            ))}
                        </Bar>
                    );
                })}
                {brush}
            </BarChart>
        );
    } else if (view === "compare") {
        // A line per tracker: solid between consecutive readings, dashed
        // across gaps, so sparse trackers still read as one line.
        chart = (
            <LineChart data={rows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                {isChange && <ReferenceLine y={0} stroke={CHART_AXIS_COLOR} strokeDasharray="3 3" opacity={0.5} />}
                {xAxis}
                {yAxis}
                {compareTooltip}
                {visible.map(({ tracker }) => {
                    const key = `${isChange ? "c" : "v"}${tracker.slug}`;
                    const color = colorOf.get(tracker.slug)!;
                    return [
                        <Line
                            key={`${tracker.slug}-bridge`}
                            type="linear"
                            dataKey={key}
                            stroke={color}
                            strokeWidth={1.5}
                            strokeDasharray="4 4"
                            strokeOpacity={0.6}
                            dot={false}
                            activeDot={false}
                            connectNulls
                            legendType="none"
                            tooltipType="none"
                            isAnimationActive={false}
                        />,
                        <Line
                            key={tracker.slug}
                            type="linear"
                            dataKey={key}
                            name={trackerLabel(tracker)}
                            stroke={color}
                            strokeWidth={2}
                            dot={gapDot(key, color)}
                            activeDot={{ r: 4 }}
                            isAnimationActive={false}
                        />,
                    ];
                })}
                {brush}
            </LineChart>
        );
    } else if (isChange) {
        chart = (
            <ComposedChart data={rows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid {...GRID_PROPS} />
                <ReferenceLine y={0} stroke={CHART_AXIS_COLOR} opacity={0.6} />
                {xAxis}
                {yAxis}
                {fleetTooltip}
                <Bar dataKey="fleetChange" radius={[3, 3, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                    {rows.map((r) => (
                        <Cell key={r.t} fill={(r.fleetChange ?? 0) < 0 ? "var(--danger)" : FLEET_COLOR} />
                    ))}
                </Bar>
                {prevLine}
                {brush}
            </ComposedChart>
        );
    } else {
        chart = (
            <ComposedChart data={rows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                    <linearGradient id="trendFleetFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={FLEET_COLOR} stopOpacity={0.3} />
                        <stop offset="95%" stopColor={FLEET_COLOR} stopOpacity={0} />
                    </linearGradient>
                </defs>
                <CartesianGrid {...GRID_PROPS} />
                {xAxis}
                {yAxis}
                {fleetTooltip}
                <Area type="monotone" dataKey="fleet" stroke={FLEET_COLOR} strokeWidth={2.5} fill="url(#trendFleetFill)" connectNulls isAnimationActive={false} />
                {prevLine}
                {brush}
            </ComposedChart>
        );
    }

    const hasData = rows.length > 0;

    // One small card per tracker that reported: latest reading, change over
    // the range and its shape.
    const trackerCards = activeTrackers
        .filter(({ tracker }) => !series.notReporting.includes(tracker.slug))
        .map(({ tracker }) => {
            let latest: number | null = null;
            let change = 0;
            const spark = series.buckets.map((b) => {
                const v = b.trackers.get(tracker.slug);
                if (v?.value != null) latest = v.value;
                change += v?.change ?? 0;
                return { t: b.timestamp, v: v?.value ?? null };
            });
            return { tracker, latest, change, spark };
        })
        .filter((c) => c.latest != null)
        .sort((a, b) => b.change - a.change);

    return (
        <div className="space-y-6">
            {summary && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <StatCard label={`${def.label} now`} value={fmt(summary.now, false)} detail="Whole fleet, latest values" />
                    <StatCard
                        label="Change over range"
                        value={fmt(summary.total, true)}
                        tone={summary.total > 0 ? "good" : summary.total < 0 ? "bad" : "default"}
                        detail={
                            range === "all"
                                ? "Since tracking began"
                                : summary.prevTotal != null
                                ? `${fmt(summary.prevTotal, true)} the period before`
                                : undefined
                        }
                    />
                    <StatCard label="Average per day" value={fmt(summary.perDay, true)} />
                    <StatCard
                        label={`Biggest ${bucketName}`}
                        value={summary.best ? fmt(summary.best.fleetChange, true) : "—"}
                        detail={summary.best ? dateOf(summary.best.timestamp) : undefined}
                    />
                </div>
            )}

            <SectionCard
                title={def.label}
                subtitle={`${isChange ? `Change per ${bucketName}` : `Value per ${bucketName}`}, ${
                    view === "fleet" ? (def.fleet === "ratio" ? "fleet upload over download" : def.fleet === "mean" ? "averaged across trackers" : "all trackers added together") : isChange && stackable ? "split by tracker" : "one line per tracker"
                }`}
                actions={
                    <>
                        {canComparePrev && (
                            <button
                                type="button"
                                aria-pressed={showPrev}
                                onClick={() => setComparePrev(!comparePrev)}
                                title="Overlay the same length of time just before this range"
                                className={`${CHIP_CLASS} inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                    showPrev
                                        ? "bg-accent-soft text-accent-strong ring-accent-line"
                                        : "bg-raised text-fg-muted ring-line-strong"
                                }`}
                            >
                                <span className="w-3 border-t-2 border-dashed border-current" />
                                Previous period
                            </button>
                        )}
                        <MetricToggle options={DATA_OPTIONS} value={dataMode} onChange={setDataMode} />
                        <MetricToggle options={VIEW_OPTIONS} value={view} onChange={setView} />
                    </>
                }
            >
                <RangePills presets={metricOptions} value={metric} onChange={setMetric} />

                <div>
                    <Collapsible show={view === "compare"} pad="pb-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {activeTrackers.map(({ tracker }) => {
                                const shown = !hidden.has(tracker.slug);
                                return (
                                    <button
                                        key={tracker.slug}
                                        type="button"
                                        aria-pressed={shown}
                                        title={`${shown ? "Hide" : "Show"} ${tracker.name}. Reported in ${series.coverage.get(tracker.slug) ?? 0} of ${bucketCount} intervals${isSparse(tracker.slug) ? ", so its line is mostly estimated" : ""}`}
                                        onClick={() => toggleTracker(tracker.slug)}
                                        className={`${CHIP_CLASS} inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                            shown
                                                ? "bg-raised text-fg-secondary ring-line-strong"
                                                : "bg-transparent text-fg-subtle ring-line line-through"
                                        }`}
                                    >
                                        <span
                                            className="w-2 h-2 rounded-full shrink-0 border-2"
                                            style={{
                                                borderColor: shown ? colorOf.get(tracker.slug) : "var(--fg-subtle)",
                                                // A hollow dot marks a tracker that reports in under half the intervals.
                                                backgroundColor: isSparse(tracker.slug) ? "transparent" : shown ? colorOf.get(tracker.slug) : "var(--fg-subtle)",
                                            }}
                                        />
                                        {trackerLabel(tracker)}
                                    </button>
                                );
                            })}
                            {hidden.size > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setHiddenSlugs(NO_SLUGS)}
                                    className="text-2xs font-semibold text-accent-fg hover:underline cursor-pointer ml-1"
                                >
                                    Show all
                                </button>
                            )}
                        </div>
                    </Collapsible>

                    {error ? (
                        <ErrorBanner message={error.message || "Failed to load history"} actionLabel="Retry" onAction={() => refetch()} />
                    ) : isLoading ? (
                        <div className="h-80 rounded-xl bg-well animate-skeleton" />
                    ) : !hasData ? (
                        <SectionEmpty message="No data recorded in this range yet. Trends fill in as your trackers sync." />
                    ) : (
                        <div className={`h-80 w-full ${chartDim}`}>
                            <motion.div
                                key={chartKey}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={FADE}
                                className="h-full w-full chart-reveal"
                            >
                                <ResponsiveContainer width="100%" height="100%">
                                    {chart}
                                </ResponsiveContainer>
                            </motion.div>
                        </div>
                    )}

                    <Collapsible show={hasData && (view === "compare" || notReporting.length > 0)} pad="pt-4">
                        <div className="text-2xs text-fg-muted space-y-0.5">
                            {view === "compare" &&
                                (isChange && stackable ? (
                                    <p>Lighter chunks are estimates: a change seen after a gap is spread evenly over the {bucketName}s since the previous reading.</p>
                                ) : (
                                    <p>Dashed lines bridge gaps between readings. A hollow dot marks a tracker that reports in under half the intervals.</p>
                                ))}
                            {notReporting.length > 0 && (
                                <p>
                                    <span className="font-semibold text-fg-secondary">No {def.label.toLowerCase()} data:</span>{" "}
                                    {notReporting.join(", ")}
                                </p>
                            )}
                        </div>
                    </Collapsible>
                </div>
            </SectionCard>

            {hasData && trackerCards.length > 0 && (
                <SectionCard title="By tracker" subtitle={`${def.label} over this range, biggest change first`}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        <AnimatePresence initial={false} mode="popLayout">
                            {trackerCards.map(({ tracker, latest, change, spark }) => (
                                <motion.div
                                    key={tracker.slug}
                                    layout
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    exit={{ opacity: 0 }}
                                    transition={FADE}
                                >
                                    <Link
                                        to={trackerPath(tracker)}
                                        className="block p-3 rounded-xl bg-well border border-line-subtle hover:border-accent-line transition-colors space-y-2"
                                    >
                                        <div className="flex items-center gap-2 min-w-0">
                                            <TrackerAvatar slug={tracker.slug} label={tracker.definition?.abbr} name={tracker.name} size="xs" />
                                            <span className="text-xs font-bold text-fg truncate">{tracker.name}</span>
                                            {isSparse(tracker.slug) && (
                                                <span
                                                    className="ml-auto text-3xs text-fg-subtle shrink-0"
                                                    title={`Reported in ${series.coverage.get(tracker.slug) ?? 0} of ${bucketCount} intervals`}
                                                >
                                                    sparse
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex items-baseline justify-between gap-2">
                                            <span className="text-sm font-black text-fg tabular-nums truncate">{fmt(latest, false)}</span>
                                            <span
                                                className={`text-2xs font-semibold tabular-nums shrink-0 ${
                                                    change > 0 ? "text-success-fg" : change < 0 ? "text-danger-fg" : "text-fg-subtle"
                                                }`}
                                            >
                                                {fmt(change, true)}
                                            </span>
                                        </div>
                                        <Sparkline data={spark} color={colorOf.get(tracker.slug)!} />
                                    </Link>
                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                </SectionCard>
            )}
        </div>
    );
}
