import { useMemo } from "react"
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts"
import type { TrackerDataPoint } from "../../types/tracker"
import { formatDate } from "../../utils/format"
import { useSettings } from "../../context/SettingsContext"

export interface ActivityChartProps {
    data: TrackerDataPoint[]
    isZoomed?: boolean
    showSeeding?: boolean
    showUploads?: boolean
    showSnatched?: boolean
    showTokens?: boolean
    height?: number
    onPointClick?: (point: { timestamp: Date }) => void
}

interface ProcessedActivityPoint {
    timestamp: Date
    timestampNum: number
    seeding: number | null
    uploads: number | null
    snatched: number | null
    tokens: number | null
}

interface ActivityTooltipProps {
    active?: boolean
    payload?: Array<{
        name: string
        value: number
        color: string
        payload: ProcessedActivityPoint
    }>
    label?: number
}

function ActivityTooltip({ active, payload, label }: ActivityTooltipProps) {
    if (!active || !payload || !payload.length) return null

    const point = payload[0].payload
    const date = label ? new Date(label) : point.timestamp

    return (
        <div className="bg-slate-900/95 backdrop-blur-md text-white px-4 py-3 rounded-xl shadow-xl border border-slate-800 text-xs min-w-47.5 space-y-2.5 z-50">
            <div className="font-semibold text-slate-300 border-b border-slate-800 pb-1.5 flex items-center justify-between gap-2">
                <span>{formatDate(date, true)}</span>
            </div>

            <div className="space-y-1.5">
                {point.seeding != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-teal-400"></span>
                            Seeding
                        </span>
                        <span className="font-semibold text-teal-300">
                            {point.seeding.toLocaleString()} torrents
                        </span>
                    </div>
                )}

                {point.uploads != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-violet-400"></span>
                            Uploads
                        </span>
                        <span className="font-semibold text-violet-300">
                            {point.uploads.toLocaleString()} torrents
                        </span>
                    </div>
                )}

                {point.snatched != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-rose-400"></span>
                            Snatched
                        </span>
                        <span className="font-semibold text-rose-300">
                            {point.snatched.toLocaleString()} torrents
                        </span>
                    </div>
                )}

                {point.tokens != null && (
                    <div className="flex items-center justify-between gap-4">
                        <span className="flex items-center gap-1.5 text-slate-400">
                            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
                            Tokens
                        </span>
                        <span className="font-semibold text-amber-300">
                            {point.tokens.toLocaleString()}
                        </span>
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

export function ActivityChart({
    data,
    isZoomed = true,
    showSeeding = true,
    showUploads = false,
    showSnatched = false,
    showTokens = false,
    height = 280,
    onPointClick,
}: ActivityChartProps) {
    const { settings } = useSettings()
    const isDark = typeof document !== "undefined"
        ? document.documentElement.classList.contains("dark")
        : settings.theme === "dark"
    const dotFill = isDark ? "#0f172a" : "#ffffff"
    const activeDotStroke = isDark ? "#0f172a" : "#ffffff"

    const chartData = useMemo<ProcessedActivityPoint[]>(() => {
        return data.map((dp) => ({
            timestamp: dp.timestamp,
            timestampNum: dp.timestamp.getTime(),
            seeding: dp.seeding,
            uploads: dp.uploads ?? null,
            snatched: dp.snatched ?? null,
            tokens: dp.tokens ?? null,
        }))
    }, [data])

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

    const formatCountYAxis = (val: number) => {
        if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`
        if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}k`
        return val.toString()
    }

    const countDomain = isZoomed
        ? ([(dataMin: number) => Math.max(0, Math.floor(dataMin * 0.95)), (dataMax: number) => Math.ceil(dataMax * 1.05)] as const)
        : ([0, (dataMax: number) => Math.ceil(dataMax * 1.1)] as const)

    return (
        <div className="w-full select-none" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                    data={chartData}
                    margin={{ top: 12, right: 15, left: -5, bottom: 0 }}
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
                        {/* Seeding Gradient */}
                        <linearGradient id="seedingGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0d9488" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#0d9488" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Uploads Gradient */}
                        <linearGradient id="uploadsGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Snatched Gradient */}
                        <linearGradient id="snatchedGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0} />
                        </linearGradient>

                        {/* Tokens Gradient */}
                        <linearGradient id="tokensGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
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

                    <YAxis
                        yAxisId="count"
                        orientation="left"
                        domain={countDomain}
                        tickFormatter={formatCountYAxis}
                        tick={{ fontSize: 11, fill: "#64748b" }}
                        tickLine={false}
                        axisLine={false}
                        width={60}
                    />

                    <Tooltip
                        content={<ActivityTooltip />}
                        cursor={{ stroke: "currentColor", className: "text-slate-300 dark:text-slate-600", strokeWidth: 1, strokeDasharray: "4 4" }}
                    />

                    {showSeeding && (
                        <Area
                            yAxisId="count"
                            type="monotone"
                            dataKey="seeding"
                            name="Seeding"
                            connectNulls={true}
                            stroke="#0d9488"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#seedingGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#0d9488", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#0d9488", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {showUploads && (
                        <Area
                            yAxisId="count"
                            type="monotone"
                            dataKey="uploads"
                            name="Uploads"
                            connectNulls={true}
                            stroke="#8b5cf6"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#uploadsGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#8b5cf6", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#8b5cf6", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {showSnatched && (
                        <Area
                            yAxisId="count"
                            type="monotone"
                            dataKey="snatched"
                            name="Snatched"
                            connectNulls={true}
                            stroke="#f43f5e"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#snatchedGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#f43f5e", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#f43f5e", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}

                    {showTokens && (
                        <Area
                            yAxisId="count"
                            type="monotone"
                            dataKey="tokens"
                            name="Tokens"
                            connectNulls={true}
                            stroke="#f59e0b"
                            strokeWidth={2}
                            fillOpacity={1}
                            fill="url(#tokensGradient)"
                            dot={{ r: 2.5, fill: dotFill, stroke: "#f59e0b", strokeWidth: 1.5 }}
                            activeDot={{ r: 6, fill: "#f59e0b", stroke: activeDotStroke, strokeWidth: 2.5 }}
                        />
                    )}
                </AreaChart>
            </ResponsiveContainer>
        </div>
    )
}
