import { useMemo } from "react"
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts"
import type { TrackerDataPoint, BonusConversion } from "../../types/tracker"
import { bytesToString, formatDate, formatRatio } from "../../utils/format"
import { useSettings } from "../../context/SettingsContext"
import { calculateEffectiveBuffer, getBestConversionRate } from "../../utils/bonusConversion"

export interface LineChartProps {
    data: TrackerDataPoint[]
    bonusConversion?: BonusConversion
    isZoomed?: boolean
    showUpload?: boolean
    showDownload?: boolean
    showBuffer?: boolean
    showRawBuffer?: boolean
    showRatio?: boolean
    showBonusPoints?: boolean
    showSeedsize?: boolean
    showRequiredRatio?: boolean
    height?: number
    onPointClick?: (point: { timestamp: Date }) => void
}

interface ProcessedChartPoint {
    timestamp: Date
    timestampNum: number
    upload: number | null
    download: number | null
    buffer: number | null
    realBuffer: number | null
    bonusBuffer: number | null
    effectiveBuffer: number | null
    ratio: number | null
    bonus_points: number | null
    seedsize: number | null
    required_ratio: number | null
}

interface CustomTooltipProps {
    active?: boolean
    payload?: Array<{
        name: string
        value: number
        color: string
        payload: ProcessedChartPoint
    }>
    label?: number
}

function CustomTooltip({ active, payload, label }: CustomTooltipProps) {
    const { settings } = useSettings()
    if (!active || !payload || !payload.length) return null

    const point = payload[0].payload
    const date = label ? new Date(label) : point.timestamp

    const currentRatioStr = (point.upload != null && point.download != null)
        ? formatRatio(point.upload, point.download).text
        : "—"

    return (
        <div className="bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-52.5 space-y-2.5 z-50">
            <div className="font-semibold text-slate-300 border-b border-slate-800 pb-1.5 flex items-center justify-between gap-2">
                <span>{formatDate(date, true)}</span>
            </div>

            <div className="space-y-1.5">
                {/* Upload */}
                {point.upload != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                            Upload
                        </span>
                        <span className="font-semibold text-slate-100">{bytesToString(point.upload, settings.unitSystem)}</span>
                    </div>
                )}

                {/* Download */}
                {point.download != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
                            Download
                        </span>
                        <span className="font-semibold text-slate-100">{bytesToString(point.download, settings.unitSystem)}</span>
                    </div>
                )}

                {/* Buffer Breakdown */}
                {(point.buffer != null || point.realBuffer != null) && (
                    <div className="space-y-1 pt-1 border-t border-slate-800/80">
                        {settings.combineBonusAndBuffer && point.bonusBuffer != null && point.realBuffer != null && point.bonusBuffer > 0 ? (
                            <>
                                <div className="flex items-center justify-between gap-4 text-[11px]">
                                    <span className="flex items-center gap-1.5 text-slate-400">
                                        <span className="w-1.5 h-1.5 rounded-full bg-sky-600"></span>
                                        Raw Buffer
                                    </span>
                                    <span className="font-semibold text-slate-300">
                                        {point.realBuffer >= 0 ? `+${bytesToString(point.realBuffer, settings.unitSystem)}` : `-${bytesToString(Math.abs(point.realBuffer), settings.unitSystem)}`}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-4 text-[11px]">
                                    <span className="text-slate-400">Bonus Buffer</span>
                                    <span className="font-semibold text-amber-400">
                                        +{bytesToString(point.bonusBuffer, settings.unitSystem)}
                                    </span>
                                </div>
                                <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/60">
                                    <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                                        <span className="w-2 h-2 rounded-full bg-sky-400"></span>
                                        Buffer
                                    </span>
                                    <span className="font-bold text-sky-300">
                                        {point.buffer != null
                                            ? point.buffer >= 0
                                                ? `+${bytesToString(point.buffer, settings.unitSystem)}`
                                                : `-${bytesToString(Math.abs(point.buffer), settings.unitSystem)}`
                                            : "—"}
                                    </span>
                                </div>
                            </>
                        ) : (
                            <div className="flex items-center justify-between gap-4">
                                <span className="flex items-center gap-1.5 text-slate-400">
                                    <span className="w-2 h-2 rounded-full bg-sky-400"></span>
                                    Buffer
                                </span>
                                <span className="font-semibold text-sky-300">
                                    {point.buffer != null
                                        ? point.buffer >= 0
                                            ? `+${bytesToString(point.buffer, settings.unitSystem)}`
                                            : `-${bytesToString(Math.abs(point.buffer), settings.unitSystem)}`
                                        : "—"}
                                </span>
                            </div>
                        )}
                    </div>
                )}

                {/* Ratio */}
                {currentRatioStr !== "—" && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-purple-400"></span>
                            Ratio
                        </span>
                        <span className="font-semibold text-purple-300">{currentRatioStr}</span>
                    </div>
                )}

                {/* Bonus Points */}
                {point.bonus_points != null && (
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/80">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                            Bonus Points
                        </span>
                        <span className="font-semibold text-amber-400">{point.bonus_points.toLocaleString()}</span>
                    </div>
                )}

                {/* Seed Size */}
                {point.seedsize != null && (
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/80">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
                            Seed Size
                        </span>
                        <span className="font-semibold text-cyan-300">{bytesToString(point.seedsize, settings.unitSystem)}</span>
                    </div>
                )}

                {/* Required Ratio */}
                {point.required_ratio != null && (
                    <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800/80">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                            Required Ratio
                        </span>
                        <span className="font-semibold text-rose-300">{point.required_ratio.toFixed(2)}</span>
                    </div>
                )}

                <div className="pt-2 border-t border-slate-800/90 text-[10px] text-blue-400 font-medium flex items-center justify-between">
                    <span>Click point to view/edit</span>
                    <span>↗</span>
                </div>
            </div>
        </div>
    )
}

export function LineChart({
    data,
    bonusConversion,
    isZoomed = true,
    showUpload = true,
    showDownload = true,
    showBuffer = false,
    showRawBuffer = false,
    showRatio = false,
    showBonusPoints = false,
    showSeedsize = false,
    showRequiredRatio = false,
    height = 340,
    onPointClick,
}: LineChartProps) {
    const { settings } = useSettings()
    const isDark = typeof document !== "undefined"
        ? document.documentElement.classList.contains("dark")
        : settings.theme === "dark"
    const dotFill = isDark ? "#0f172a" : "#ffffff"
    const activeDotStroke = isDark ? "#0f172a" : "#ffffff"

    const uploadConversion = bonusConversion?.upload
    const bestRate = uploadConversion ? getBestConversionRate(uploadConversion) : 0

    const chartData = useMemo<ProcessedChartPoint[]>(() => {
        return data.map((dp) => {
            const hasTraffic = dp.upload != null && dp.download != null
            const realBuffer = hasTraffic ? dp.upload! - dp.download! : null
            const bonusBuffer = (dp.bonus_points != null && dp.bonus_points > 0 && bestRate > 0)
                ? Math.round(dp.bonus_points * bestRate)
                : null
            const effectiveBuffer = calculateEffectiveBuffer(
                realBuffer,
                dp.bonus_points,
                uploadConversion,
                { upload: dp.upload, download: dp.download }
            )
            const displayBuffer = settings.combineBonusAndBuffer && effectiveBuffer != null
                ? effectiveBuffer
                : realBuffer

            const ratioObj = hasTraffic ? formatRatio(dp.upload, dp.download) : null
            const ratio = ratioObj && Number.isFinite(ratioObj.ratio) ? ratioObj.ratio : null

            return {
                timestamp: dp.timestamp,
                timestampNum: dp.timestamp.getTime(),
                upload: dp.upload,
                download: dp.download,
                buffer: displayBuffer,
                realBuffer,
                bonusBuffer,
                effectiveBuffer,
                ratio,
                bonus_points: dp.bonus_points,
                seedsize: dp.seedsize ?? null,
                required_ratio: dp.required_ratio ?? null,
            }
        })
    }, [data, bestRate, uploadConversion, settings.combineBonusAndBuffer])

    if (!chartData.length) {
        return null
    }

    const formatXAxis = (tickItem: number) => {
        const d = new Date(tickItem)
        return d.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        })
    }

    const formatByteYAxis = (val: number) => {
        return bytesToString(val, settings.unitSystem)
    }

    const formatRatioYAxis = (val: number) => {
        return `${val.toFixed(1)}x`
    }

    const formatPointsYAxis = (val: number) => {
        if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`
        if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}k`
        return val.toString()
    }

    // Y-Axis domain for bytes: Dynamic tight zoom vs zero baseline
    const byteDomain = isZoomed
        ? ([(dataMin: number) => Math.max(0, Math.floor(dataMin * 0.995)), (dataMax: number) => Math.ceil(dataMax * 1.005)] as const)
        : ([0, (dataMax: number) => Math.ceil(dataMax * 1.05)] as const)

    const needsRightAxis = showRatio || showBonusPoints || showRequiredRatio

    return (
        <div className="w-full select-none" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                    data={chartData}
                    margin={{ top: 12, right: needsRightAxis ? 15 : 5, left: -5, bottom: 0 }}
                    onClick={(state) => {
                        if (!onPointClick || !state) return
                        const index =
                            typeof state.activeIndex === "number"
                                ? state.activeIndex
                                : typeof state.activeTooltipIndex === "number"
                                ? state.activeTooltipIndex
                                : -1
                        if (index >= 0 && index < chartData.length) {
                            onPointClick({ timestamp: chartData[index].timestamp })
                        } else if (state.activeLabel) {
                            const d = new Date(Number(state.activeLabel))
                            if (!isNaN(d.getTime())) {
                                onPointClick({ timestamp: d })
                            }
                        }
                    }}
                >
                    <defs>
                        {/* Upload Gradient */}
                        <linearGradient id="uploadGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Download Gradient */}
                        <linearGradient id="downloadGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Buffer Gradient */}
                        <linearGradient id="bufferGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Raw Buffer Gradient */}
                        <linearGradient id="rawBufferGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0284c7" stopOpacity={0.2} />
                            <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Bonus Points Gradient */}
                        <linearGradient id="bonusGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Seed Size Gradient */}
                        <linearGradient id="seedsizeGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                        </linearGradient>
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

                    {/* Primary Left Y-Axis (Bytes) */}
                    <YAxis
                        yAxisId="bytes"
                        orientation="left"
                        domain={byteDomain}
                        tickFormatter={formatByteYAxis}
                        tick={{ fontSize: 11, fill: "#94a3b8" }}
                        tickLine={false}
                        axisLine={false}
                        width={75}
                    />

                    {/* Secondary Right Y-Axis (Ratio or Bonus Points) */}
                    {(showRatio || showRequiredRatio) && (
                        <YAxis
                            yAxisId="ratio"
                            orientation="right"
                            domain={["auto", "auto"]}
                            tickFormatter={formatRatioYAxis}
                            tick={{ fontSize: 11, fill: showRatio ? "#a855f7" : "#ef4444" }}
                            tickLine={false}
                            axisLine={false}
                            width={50}
                        />
                    )}

                    {!showRatio && !showRequiredRatio && showBonusPoints && (
                        <YAxis
                            yAxisId="points"
                            orientation="right"
                            domain={["auto", "auto"]}
                            tickFormatter={formatPointsYAxis}
                            tick={{ fontSize: 11, fill: "#f59e0b" }}
                            tickLine={false}
                            axisLine={false}
                            width={50}
                        />
                    )}

                    <Tooltip
                        content={<CustomTooltip />}
                        cursor={{ stroke: "currentColor", className: "text-slate-300 dark:text-slate-600", strokeWidth: 1, strokeDasharray: "4 4" }}
                    />

                    {/* 1. Upload Series */}
                    {showUpload && (
                        <Area
                            yAxisId="bytes"
                            type="monotone"
                            dataKey="upload"
                            name="Upload"
                            connectNulls={true}
                            stroke="#10b981"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#uploadGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#10b981", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#10b981", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 2. Download Series */}
                    {showDownload && (
                        <Area
                            yAxisId="bytes"
                            type="monotone"
                            dataKey="download"
                            name="Download"
                            connectNulls={true}
                            stroke="#6366f1"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#downloadGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#6366f1", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#6366f1", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 3a. Raw Buffer Series */}
                    {showRawBuffer && (
                        <Area
                            yAxisId="bytes"
                            type="monotone"
                            dataKey="realBuffer"
                            name="Raw Buffer"
                            connectNulls={true}
                            stroke="#0284c7"
                            strokeWidth={2}
                            strokeDasharray="2 2"
                            fillOpacity={1}
                            fill="url(#rawBufferGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#0284c7", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#0284c7", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 3b. Buffer Series */}
                    {showBuffer && (
                        <Area
                            yAxisId="bytes"
                            type="monotone"
                            dataKey="buffer"
                            name="Buffer"
                            connectNulls={true}
                            stroke="#0ea5e9"
                            strokeWidth={2}
                            strokeDasharray="4 4"
                            fillOpacity={1}
                            fill="url(#bufferGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#0ea5e9", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#0ea5e9", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 4. Ratio Series */}
                    {showRatio && (
                        <Line
                            yAxisId="ratio"
                            type="monotone"
                            dataKey="ratio"
                            name="Ratio"
                            connectNulls={true}
                            stroke="#a855f7"
                            strokeWidth={2}
                            dot={{ r: 2.5, fill: dotFill, stroke: "#a855f7", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#a855f7", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 5. Bonus Points Series */}
                    {showBonusPoints && (
                        <Area
                            yAxisId={showRatio || showRequiredRatio ? "bytes" : "points"}
                            type="monotone"
                            dataKey="bonus_points"
                            name="Bonus Points"
                            connectNulls={true}
                            stroke="#f59e0b"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#bonusGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#f59e0b", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#f59e0b", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 6. Seed Size Series */}
                    {showSeedsize && (
                        <Area
                            yAxisId="bytes"
                            type="monotone"
                            dataKey="seedsize"
                            name="Seed Size"
                            connectNulls={true}
                            stroke="#06b6d4"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#seedsizeGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#06b6d4", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#06b6d4", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {/* 7. Required Ratio Series */}
                    {showRequiredRatio && (
                        <Line
                            yAxisId="ratio"
                            type="monotone"
                            dataKey="required_ratio"
                            name="Required Ratio"
                            connectNulls={true}
                            stroke="#ef4444"
                            strokeWidth={2}
                            strokeDasharray="4 4"
                            dot={{ r: 2, fill: "#ef4444" }}
                            activeDot={{ r: 5, fill: "#ef4444", stroke: activeDotStroke, strokeWidth: 2 }}
                        />
                    )}
                </AreaChart>
            </ResponsiveContainer>
        </div>
    )
}

