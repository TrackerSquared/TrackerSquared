import { useId, useMemo, type FC } from "react"
import { ResponsiveContainer, ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea } from "recharts"
import type { BonusConversion, DataPointSource, TrackerDataPoint } from "../../types/tracker"
import { bytesToString, formatDate, formatRatio } from "../../utils/format"
import { useSettings } from "../../context/SettingsContext"
import { formatUnitTick, formatUnitValue } from "../../utils/metricFormat"
import { calculateEffectiveBuffer, calculateRedeemableBonus, calculateReserveBuffer, calculateTokensConversion } from "../../utils/bonusConversion"
import { bufferOf, uploadAsBuffer } from "../../utils/buffer"
import { CHART_AXIS_COLOR, GRID_PROPS } from "./chartTheme"
import { axisOrder, type HistoryMetric, type HistoryMetricKey } from "../tracker/historyMetrics"
import { TRACKER_EVENT_KIND_LABELS, type TrackerEventKind } from "../../types/trackerEvents"
import type { FreeleechBand } from "../../utils/trackerEvents"
import { FreeleechIcon, PersonalFreeleechIcon, type IconProps } from "../tracker/ProgressionIcons"

export interface TrackerHistoryChartProps {
    data: TrackerDataPoint[]
    // The lines to draw, in the order they were picked.
    metrics: HistoryMetric[]
    bonusConversion?: BonusConversion
    // The site's buffer ratio, from bufferRatioOf.
    bufferRatio: number
    // Fit each axis to its data rather than starting it at zero.
    isZoomed?: boolean
    height?: number
    // Times freeleech ran, shaded behind the lines (see freeleechBands).
    freeleech?: FreeleechBand[]
    onPointClick?: (point: { timestamp: Date; source?: DataPointSource }) => void
}

type ChartPoint = { timestampNum: number; timestamp: Date; source: DataPointSource; bonusBuffer: number | null } & Record<HistoryMetricKey, number | null>

interface TooltipProps {
    active?: boolean
    payload?: Array<{ payload: ChartPoint }>
    label?: number
    metrics: HistoryMetric[]
    combineBonus: boolean
    freeleech: FreeleechBand[]
}

function HistoryTooltip({ active, payload, label, metrics, combineBonus, freeleech }: TooltipProps) {
    const { settings } = useSettings()
    if (!active || !payload || !payload.length) return null
    const point = payload[0].payload
    const date = label ? new Date(label) : point.timestamp
    // The kinds of freeleech running at this point, each named once.
    const freeleechKinds = [...new Set(freeleech.filter((b) => b.start <= point.timestampNum && point.timestampNum <= b.end).map((b) => b.kind))]

    return (
        <div className="bg-inverse/95 backdrop-blur-md text-on-inverse px-4 py-3 rounded-xl shadow-xl border border-on-inverse/10 text-xs min-w-52 space-y-2.5 z-50">
            <div className="font-semibold text-on-inverse/85 border-b border-on-inverse/10 pb-1.5">{formatDate(date, true)}</div>
            <div className="space-y-1.5">
                {metrics.map((m) => {
                    const val = point[m.key]
                    return (
                        <div key={m.key}>
                            <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-on-inverse/60">
                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: m.color }} />
                                    {m.label}
                                </span>
                                <span className="font-semibold">{val != null ? formatUnitValue(m.unit, val, settings.unitSystem) : "—"}</span>
                            </div>
                            {/* Combined buffer: say how much of it is bonus points. */}
                            {m.key === "buffer" && combineBonus && point.bonusBuffer != null && point.bonusBuffer > 0 && (
                                <div className="flex items-center justify-between gap-4 text-2xs pl-3.5">
                                    <span className="text-on-inverse/50">of which bonus</span>
                                    <span className="font-semibold text-warning">+{bytesToString(point.bonusBuffer, settings.unitSystem)}</span>
                                </div>
                            )}
                        </div>
                    )
                })}
                {freeleechKinds.map((kind) => {
                    const Icon = FREELEECH_KIND_ICON[kind]
                    return (
                        <div key={kind} className="flex items-center gap-1.5 text-success">
                            <Icon className="w-3 h-3" strokeWidth={2} aria-hidden />
                            {TRACKER_EVENT_KIND_LABELS[kind]}
                        </div>
                    )
                })}
                <div className="pt-2 border-t border-on-inverse/10 text-3xs text-on-inverse/60 font-medium flex items-center justify-between">
                    <span>Click point to view/edit</span>
                    <span>↗</span>
                </div>
            </div>
        </div>
    )
}

// How tall the freeleech strips along the top and bottom of the chart are,
// and the icon marking each period's start.
const FREELEECH_STRIP_PX = 2
const FREELEECH_ICON_PX = 10

// Each kind of freeleech has its own icon and hatch angle, so where both run
// the hatches cross.
const FREELEECH_KIND_ICON: Record<TrackerEventKind, FC<IconProps>> = {
    freeleech: FreeleechIcon,
    personal_freeleech: PersonalFreeleechIcon,
}
const FREELEECH_KIND_ANGLE: Record<TrackerEventKind, number> = {
    freeleech: 45,
    personal_freeleech: -45,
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
export function TrackerHistoryChart({ data, metrics, bonusConversion, bufferRatio, isZoomed = true, height = 340, freeleech = [], onPointClick }: TrackerHistoryChartProps) {
    const { settings } = useSettings()
    // Dots are filled with the card colour so they read as hollow.
    const dotFill = "var(--surface)"
    // Unique per chart, as SVG ids are page-wide.
    const hatchBase = `freeleech-hatch-${useId().replaceAll(":", "")}`
    const hatchId = (kind: TrackerEventKind) => `${hatchBase}-${kind}`

    const uploadConversion = bonusConversion?.upload
    const tokensConversion = bonusConversion?.tokens
    const combineBonus = Boolean(settings.combineBonusAndBuffer && uploadConversion)

    const chartData = useMemo<ChartPoint[]>(
        () =>
            data.map((dp) => {
                const hasTraffic = dp.upload != null && dp.download != null
                const rawBuffer = bufferOf(dp.upload, dp.download, bufferRatio)
                const effective = calculateEffectiveBuffer(rawBuffer, dp.bonus_points, uploadConversion, bufferRatio)
                const bonusUpload = calculateReserveBuffer(dp.bonus_points, uploadConversion)
                const ratio = hasTraffic ? formatRatio(dp.upload, dp.download).ratio : null
                // What the points would buy. A point without bonus points has
                // none of these, rather than zero.
                const hasBonus = dp.bonus_points != null
                const tokens = hasBonus && tokensConversion ? calculateTokensConversion(dp.bonus_points, tokensConversion) : null
                return {
                    timestamp: dp.timestamp,
                    timestampNum: dp.timestamp.getTime(),
                    source: dp.source,
                    upload: dp.upload,
                    download: dp.download,
                    buffer: settings.combineBonusAndBuffer && effective != null ? effective : rawBuffer,
                    raw_buffer: rawBuffer,
                    bonusBuffer: bonusUpload > 0 ? uploadAsBuffer(bonusUpload, bufferRatio) : null,
                    ratio: ratio != null && Number.isFinite(ratio) ? ratio : null,
                    bonus_points: dp.bonus_points,
                    redeemable: hasBonus && uploadConversion
                        ? calculateRedeemableBonus(dp.bonus_points, uploadConversion, bufferRatio, { upload: dp.upload, download: dp.download, buffer: rawBuffer })
                        : null,
                    potential_upload: hasBonus && uploadConversion ? bonusUpload : null,
                    redeemable_tokens: tokens?.currentTokens ?? null,
                    potential_tokens: tokens?.totalTokens ?? null,
                    seeding: dp.seeding,
                    seedsize: dp.seedsize ?? null,
                    uploads: dp.uploads ?? null,
                    snatched: dp.snatched ?? null,
                    tokens: dp.tokens ?? null,
                    required_ratio: dp.required_ratio ?? null,
                    average_seedtime: dp.average_seedtime ?? null,
                }
            }),
        [data, bufferRatio, uploadConversion, tokensConversion, settings.combineBonusAndBuffer]
    )

    if (!chartData.length) return null

    const axes = axisOrder(metrics)
    const domain = axisDomain(isZoomed)
    const formatXAxis = (tick: number) =>
        new Date(tick).toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })

    return (
        <div className={`w-full select-none ${onPointClick ? "cursor-pointer" : ""}`} style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                    data={chartData}
                    margin={{ top: 12, right: axes.length > 1 ? 15 : 5, left: -5, bottom: 0 }}
                    onClick={(state) => {
                        // Recharts 3 gives the index as a string, or null when
                        // nothing is active (and Number(null) would be 0).
                        if (!onPointClick || state?.activeTooltipIndex == null) return
                        const index = Number(state.activeTooltipIndex)
                        const point = Number.isInteger(index) ? chartData[index] : undefined
                        if (point) onPointClick({ timestamp: point.timestamp, source: point.source })
                    }}
                >
                    <defs>
                        {metrics.map((m) => (
                            <linearGradient key={m.key} id={`history-${m.key}`} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor={m.color} stopOpacity={0.2} />
                                <stop offset="95%" stopColor={m.color} stopOpacity={0} />
                            </linearGradient>
                        ))}
                        {(Object.keys(FREELEECH_KIND_ANGLE) as TrackerEventKind[]).map((kind) => (
                            <pattern key={kind} id={hatchId(kind)} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform={`rotate(${FREELEECH_KIND_ANGLE[kind]})`}>
                                <line x1={0} y1={0} x2={0} y2={6} stroke="var(--success)" strokeOpacity={0.25} strokeWidth={1.5} />
                            </pattern>
                        ))}
                    </defs>

                    <CartesianGrid {...GRID_PROPS} />

                    {/* Freeleech, behind the lines: hatched across the full height
                        (site one way, personal the other), with solid strips along
                        the top and bottom like a timeline track, and an icon where
                        each period starts (when it fits): a star for site, a person
                        for personal. */}
                    {freeleech.map((band) => (
                        <ReferenceArea
                            key={`${band.kind}-${band.start}`}
                            yAxisId={axes[0]}
                            x1={band.start}
                            x2={band.end}
                            ifOverflow="hidden"
                            shape={({ x, y, width, height }: { x: number; y: number; width: number; height: number }) => {
                                // A person starting where a site band's star is drawn sits
                                // beside the star instead of on it. The band's own pixels
                                // give the axis scale, to place the other band's start.
                                const pxPerMs = width / (band.end - band.start)
                                const besideStar =
                                    band.kind === "personal_freeleech" &&
                                    freeleech.some(
                                        (b) =>
                                            b.kind === "freeleech" &&
                                            b.startsInWindow &&
                                            (b.end - b.start) * pxPerMs >= FREELEECH_ICON_PX + 4 &&
                                            Math.abs(b.start - band.start) * pxPerMs < FREELEECH_ICON_PX + 2,
                                    )
                                return (
                                    <g>
                                        <rect x={x} y={y} width={width} height={height} fill={`url(#${hatchId(band.kind)})`} />
                                        <rect x={x} y={y} width={width} height={FREELEECH_STRIP_PX} fill="var(--success)" fillOpacity={0.7} />
                                        <rect x={x} y={y + height - FREELEECH_STRIP_PX} width={width} height={FREELEECH_STRIP_PX} fill="var(--success)" fillOpacity={0.7} />
                                        {band.startsInWindow && width >= FREELEECH_ICON_PX + 4 && (band.kind === "freeleech" ? (
                                            <FreeleechIcon
                                                x={x + 2}
                                                y={y + FREELEECH_STRIP_PX + 2}
                                                width={FREELEECH_ICON_PX}
                                                height={FREELEECH_ICON_PX}
                                                className="text-success-fg"
                                                fill="currentColor"
                                                strokeWidth={2}
                                                aria-hidden
                                            />
                                        ) : (
                                            <PersonalFreeleechIcon
                                                x={x + 2 + (besideStar ? FREELEECH_ICON_PX + 2 : 0)}
                                                y={y + FREELEECH_STRIP_PX + 2}
                                                width={FREELEECH_ICON_PX}
                                                height={FREELEECH_ICON_PX}
                                                className="text-success-fg"
                                                strokeWidth={2.5}
                                                aria-hidden
                                            />
                                        ))}
                                    </g>
                                )
                            }}
                        />
                    ))}

                    <XAxis
                        dataKey="timestampNum"
                        type="number"
                        domain={["dataMin", "dataMax"]}
                        tickFormatter={formatXAxis}
                        tick={{ fontSize: 11, fill: CHART_AXIS_COLOR }}
                        tickLine={false}
                        axisLine={{ stroke: "var(--line-strong)" }}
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
                                tickFormatter={(v: number) => formatUnitTick(unit, v, settings.unitSystem)}
                                // One metric on the axis: its ticks take its colour.
                                tick={{ fontSize: 11, fill: onAxis.length === 1 ? onAxis[0].color : CHART_AXIS_COLOR }}
                                tickLine={false}
                                axisLine={false}
                                width={unit === "bytes" ? 75 : 50}
                            />
                        )
                    })}

                    {/* The buffer ratio, when a ratio is charted. Discarded when it
                        falls outside the axis, so it never stretches the scale. */}
                    {axes.includes("ratio") && (
                        <ReferenceLine
                            yAxisId="ratio"
                            y={bufferRatio}
                            ifOverflow="discard"
                            stroke={CHART_AXIS_COLOR}
                            strokeDasharray="6 4"
                            strokeWidth={1}
                            label={{
                                value: `Buffer ratio ${bufferRatio.toFixed(2)}`,
                                position: "insideBottomRight",
                                fill: CHART_AXIS_COLOR,
                                fontSize: 10,
                            }}
                        />
                    )}

                    <Tooltip
                        content={<HistoryTooltip metrics={metrics} combineBonus={combineBonus} freeleech={freeleech} />}
                        cursor={{ stroke: "var(--line-emphasis)", strokeWidth: 1, strokeDasharray: "4 4" }}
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
