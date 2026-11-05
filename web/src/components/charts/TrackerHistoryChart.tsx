import { useMemo } from "react"
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts"
import type { BonusConversion, DataPointSource, TrackerDataPoint } from "../../types/tracker"
import { bytesToString, formatDate, formatRatio, formatShortDuration } from "../../utils/format"
import { useSettings } from "../../context/SettingsContext"
import { calculateEffectiveBuffer, getBestConversionRate } from "../../utils/bonusConversion"
import { axisOrder, type HistoryMetric, type HistoryMetricKey, type HistoryUnit } from "../tracker/historyMetrics"
import type { UnitSystemOption } from "../../types/settings"

export interface TrackerHistoryChartProps {
    data: TrackerDataPoint[]
    // The lines to draw, in the order they were picked.
    metrics: HistoryMetric[]
    bonusConversion?: BonusConversion
    // Fit each axis to its data rather than starting it at zero.
    isZoomed?: boolean
    height?: number
    onPointClick?: (point: { timestamp: Date; source?: DataPointSource }) => void
}

type ChartPoint = { timestampNum: number; timestamp: Date; source: DataPointSource; bonusBuffer: number | null } & Record<HistoryMetricKey, number | null>

function compact(val: number): string {
    if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`
    if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}k`
    return Number.isInteger(val) ? val.toString() : val.toFixed(1)
}

function signedBytes(val: number, unitSystem: UnitSystemOption): string {
    return val >= 0 ? bytesToString(val, unitSystem) : `-${bytesToString(Math.abs(val), unitSystem)}`
}

// A value as the axis shows it: short.
function formatTick(unit: HistoryUnit, val: number, unitSystem: UnitSystemOption): string {
    switch (unit) {
        case "bytes":
            return signedBytes(val, unitSystem)
        case "ratio":
            return `${val.toFixed(1)}x`
        case "duration":
            return formatShortDuration(val)
        default:
            return compact(val)
    }
}

// A value as the tooltip shows it: in full.
function formatValue(metric: HistoryMetric, val: number, unitSystem: UnitSystemOption): string {
    switch (metric.unit) {
        case "bytes":
            return signedBytes(val, unitSystem)
        case "ratio":
            return val.toFixed(2)
        case "duration":
            return formatShortDuration(val)
        default:
            return val.toLocaleString()
    }
}

interface TooltipProps {
    active?: boolean
    payload?: Array<{ payload: ChartPoint }>
    label?: number
    metrics: HistoryMetric[]
    combineBonus: boolean
}

function HistoryTooltip({ active, payload, label, metrics, combineBonus }: TooltipProps) {
    const { settings } = useSettings()
    if (!active || !payload || !payload.length) return null
    const point = payload[0].payload
    const date = label ? new Date(label) : point.timestamp

    return (
        <div className="bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-52 space-y-2.5 z-50">
            <div className="font-semibold text-slate-300 border-b border-slate-800 pb-1.5">{formatDate(date, true)}</div>
            <div className="space-y-1.5">
                {metrics.map((m) => {
                    const val = point[m.key]
                    return (
                        <div key={m.key}>
                            <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-400">
                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                                    {m.label}
                                </span>
                                <span className="font-semibold text-slate-100">{val != null ? formatValue(m, val, settings.unitSystem) : "—"}</span>
                            </div>
                            {/* Combined buffer: say how much of it is bonus points. */}
                            {m.key === "buffer" && combineBonus && point.bonusBuffer != null && point.bonusBuffer > 0 && (
                                <div className="flex items-center justify-between gap-4 text-[11px] pl-3.5">
                                    <span className="text-slate-500">of which bonus</span>
                                    <span className="font-semibold text-amber-400">+{bytesToString(point.bonusBuffer, settings.unitSystem)}</span>
                                </div>
                            )}
                        </div>
                    )
                })}
                <div className="pt-2 border-t border-slate-800/90 text-[10px] text-blue-400 font-medium flex items-center justify-between">
                    <span>Click point to view/edit</span>
                    <span>↗</span>
                </div>
            </div>
        </div>
    )
}

// Zoomed, an axis hugs its data with a little room either side; otherwise it
// starts at zero (or goes below it, for a negative buffer).
function axisDomain(isZoomed: boolean) {
    if (isZoomed) {
        return [
            (min: number) => (min >= 0 ? min * 0.98 : min * 1.02),
            (max: number) => (max >= 0 ? max * 1.02 : max * 0.98),
        ] as const
    }
    return [(min: number) => Math.min(0, min), (max: number) => Math.max(0, max) * 1.05] as const
}

// The tracker's history, one line per picked metric. Bytes share an axis and
// ratios share an axis; every other metric is scaled on its own. The first two
// axes picked are drawn, left then right.
export function TrackerHistoryChart({ data, metrics, bonusConversion, isZoomed = true, height = 340, onPointClick }: TrackerHistoryChartProps) {
    const { settings } = useSettings()
    const isDark = typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : settings.theme === "dark"
    const dotFill = isDark ? "#0f172a" : "#ffffff"

    const uploadConversion = bonusConversion?.upload
    const bestRate = uploadConversion ? getBestConversionRate(uploadConversion) : 0
    const combineBonus = Boolean(settings.combineBonusAndBuffer && uploadConversion)

    const chartData = useMemo<ChartPoint[]>(
        () =>
            data.map((dp) => {
                const hasTraffic = dp.upload != null && dp.download != null
                const rawBuffer = hasTraffic ? dp.upload! - dp.download! : null
                const effective = calculateEffectiveBuffer(rawBuffer, dp.bonus_points, uploadConversion, { upload: dp.upload, download: dp.download })
                const ratio = hasTraffic ? formatRatio(dp.upload, dp.download).ratio : null
                return {
                    timestamp: dp.timestamp,
                    timestampNum: dp.timestamp.getTime(),
                    source: dp.source,
                    upload: dp.upload,
                    download: dp.download,
                    buffer: settings.combineBonusAndBuffer && effective != null ? effective : rawBuffer,
                    raw_buffer: rawBuffer,
                    bonusBuffer: dp.bonus_points != null && dp.bonus_points > 0 && bestRate > 0 ? Math.round(dp.bonus_points * bestRate) : null,
                    ratio: ratio != null && Number.isFinite(ratio) ? ratio : null,
                    bonus_points: dp.bonus_points,
                    seeding: dp.seeding,
                    seedsize: dp.seedsize ?? null,
                    uploads: dp.uploads ?? null,
                    snatched: dp.snatched ?? null,
                    tokens: dp.tokens ?? null,
                    required_ratio: dp.required_ratio ?? null,
                    average_seedtime: dp.average_seedtime ?? null,
                }
            }),
        [data, bestRate, uploadConversion, settings.combineBonusAndBuffer]
    )

    if (!chartData.length) return null

    const axes = axisOrder(metrics)
    const domain = axisDomain(isZoomed)
    const formatXAxis = (tick: number) =>
        new Date(tick).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })

    return (
        <div className="w-full select-none" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                    data={chartData}
                    margin={{ top: 12, right: axes.length > 1 ? 15 : 5, left: -5, bottom: 0 }}
                    onClick={(state) => {
                        if (!onPointClick || !state) return
                        const index = typeof state.activeIndex === "number" ? state.activeIndex : typeof state.activeTooltipIndex === "number" ? state.activeTooltipIndex : -1
                        if (index >= 0 && index < chartData.length) {
                            onPointClick({ timestamp: chartData[index].timestamp, source: chartData[index].source })
                        }
                    }}
                >
                    <defs>
                        {metrics.map((m) => (
                            <linearGradient key={m.key} id={`history-${m.key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={m.color} stopOpacity={0.2} />
                                <stop offset="95%" stopColor={m.color} stopOpacity={0} />
                            </linearGradient>
                        ))}
                    </defs>

                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-slate-100 dark:text-slate-800/70" />

                    <XAxis
                        dataKey="timestampNum"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        tickFormatter={formatXAxis}
                        tick={{ fontSize: 11, fill: "#94a3b8" }}
                        tickLine={false}
                        axisLine={{ stroke: "currentColor", className: "text-slate-200 dark:text-slate-700" }}
                        dy={8}
                    />

                    {axes.map((axis, i) => {
                        const onAxis = metrics.filter((m) => m.axis === axis)
                        const unit = onAxis[0].unit
                        return (
                            <YAxis
                                key={axis}
                                yAxisId={axis}
                                orientation={i === 1 ? "right" : "left"}
                                hide={i > 1}
                                domain={domain}
                                tickFormatter={(v: number) => formatTick(unit, v, settings.unitSystem)}
                                // One metric on the axis: its ticks take its colour.
                                tick={{ fontSize: 11, fill: onAxis.length === 1 ? onAxis[0].color : "#94a3b8" }}
                                tickLine={false}
                                axisLine={false}
                                width={unit === "bytes" ? 75 : 50}
                            />
                        )
                    })}

                    <Tooltip
                        content={<HistoryTooltip metrics={metrics} combineBonus={combineBonus} />}
                        cursor={{ stroke: "currentColor", className: "text-slate-300 dark:text-slate-600", strokeWidth: 1, strokeDasharray: "4 4" }}
                    />

                    {metrics.map((m) => {
                        const common = {
                            yAxisId: m.axis,
                            type: "monotone" as const,
                            dataKey: m.key,
                            name: m.label,
                            connectNulls: true,
                            stroke: m.color,
                            strokeWidth: 2,
                            strokeDasharray: m.dashed ? "4 4" : undefined,
                            dot: { r: 2.5, fill: dotFill, stroke: m.color, strokeWidth: 1.5 },
                            activeDot: { r: 6, fill: m.color, stroke: dotFill, strokeWidth: 2.5 },
                        }
                        return m.line ? <Line key={m.key} {...common} /> : <Area key={m.key} {...common} fillOpacity={1} fill={`url(#history-${m.key})`} />
                    })}
                </ComposedChart>
            </ResponsiveContainer>
        </div>
    )
}
