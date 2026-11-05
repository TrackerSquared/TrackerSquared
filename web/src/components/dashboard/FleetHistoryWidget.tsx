import { useMemo, useState } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from "recharts";
import { listDataPoints } from "../../api/datapoints";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { QueryRange, Resolution, Stats, TrackerDataPoint } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatBuffer, formatDate, formatDeltaBytes, formatDeltaNumber } from "../../utils/format";
import { fleetSeries, type FleetMetric } from "../../utils/fleetSeries";
import { normalizeQueryRange, rangeLabel } from "../../utils/ranges";
import { DashboardTile } from "./DashboardTile";
import { MetricToggle } from "./MetricToggle";
import { TileMessage, TileSkeleton } from "./TileStates";
import type { WidgetProps } from "./types";

const HOUR = 3600_000;

// How finely to sample each dashboard range.
const SAMPLING: Partial<Record<QueryRange, { resolution: Resolution; bucketMs: number }>> = {
  "1d": { resolution: "1h", bucketMs: HOUR },
  "1w": { resolution: "6h", bucketMs: 6 * HOUR },
  "1M": { resolution: "1d", bucketMs: 24 * HOUR },
};

const METRICS: { value: FleetMetric; label: string; title: string }[] = [
  { value: "buffer", label: "Buf", title: "Buffer" },
  { value: "upload", label: "Up", title: "Upload" },
  { value: "bonus", label: "BP", title: "Bonus points" },
];

// Full class names and colours per metric.
const COLORS: Record<FleetMetric, { stroke: string; text: string }> = {
  buffer: { stroke: "#0ea5e9", text: "text-sky-600 dark:text-sky-400" },
  upload: { stroke: "#10b981", text: "text-emerald-600 dark:text-emerald-400" },
  bonus: { stroke: "#f59e0b", text: "text-amber-600 dark:text-amber-400" },
};

const PULSE_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125h3.75l2.25-6 4.5 12 2.25-6H21" />
  </svg>
);

function formatValue(metric: FleetMetric, value: number, unitSystem: UnitSystemOption): string {
  if (metric === "bonus") return Math.round(value).toLocaleString();
  if (metric === "buffer") return formatBuffer(value, unitSystem);
  return bytesToString(value, unitSystem);
}

function formatChange(metric: FleetMetric, change: number, unitSystem: UnitSystemOption) {
  return metric === "bonus" ? formatDeltaNumber(Math.round(change)) : formatDeltaBytes(change, unitSystem);
}

// The fleet's total buffer, upload or bonus over the range: the latest figure,
// how much it moved, and a sparkline of the way there.
export function FleetHistoryWidget({ trackersWithStats, range }: WidgetProps) {
  const { settings } = useSettings();
  const [metric, setMetric] = useState<FleetMetric>("buffer");
  const span = SAMPLING[normalizeQueryRange(range)];

  // Start where the server's stats for this range start, so the sparkline and
  // the baseline below line up with the rest of the dashboard.
  const from = trackersWithStats.find((t) => t.stats)?.stats?.start.getTime() ?? null;
  const { data, isLoading, error } = useQuery<TrackerDataPoint[]>(
    `datapoints:fleet:${range}:${from}`,
    () => listDataPoints({ resolution: span!.resolution, from: new Date(from!), limit: 5000 }),
    { staleTimeMs: 180_000, enabled: Boolean(span) && from != null, keepPreviousData: true }
  );

  // Each tracker's values when the range began, from the same stats the rest
  // of the dashboard uses, so the change here matches the summary.
  const baseline = useMemo(() => {
    const map = new Map<number, Partial<Stats>>();
    for (const { tracker, stats } of trackersWithStats) {
      if (stats) map.set(tracker.id, stats.previous);
    }
    return map;
  }, [trackersWithStats]);

  const series = useMemo(
    () => (span && from != null && data ? fleetSeries(data, metric, span.bucketMs, from, baseline) : []),
    [data, metric, span, from, baseline]
  );

  const latest = series.at(-1)?.value;
  const change = latest != null && series.length > 1 ? latest - series[0].value : null;
  const delta = change == null ? null : formatChange(metric, change, settings.unitSystem);
  const color = COLORS[metric];

  return (
    <DashboardTile
      title="Fleet history"
      icon={PULSE_ICON}
      iconClassName={color.text}
      badge={<span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{rangeLabel(range)}</span>}
      actions={<MetricToggle options={METRICS} value={metric} onChange={setMetric} />}
    >
      {!span || from == null ? (
        <TileMessage>No history for this range.</TileMessage>
      ) : isLoading && !data ? (
        <TileSkeleton rows={2} />
      ) : error ? (
        <TileMessage tone="error">Couldn't load history.</TileMessage>
      ) : series.length === 0 ? (
        <TileMessage>No data in this range yet.</TileMessage>
      ) : (
        <div className="h-full min-h-40 flex flex-col gap-2">
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">
              {formatValue(metric, latest!, settings.unitSystem)}
            </span>
            {delta && (
              <span
                className={`text-xs font-semibold ${
                  delta.isPositive
                    ? "text-emerald-600 dark:text-emerald-400"
                    : delta.isNegative
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-500 dark:text-slate-400"
                }`}
              >
                {delta.text}
              </span>
            )}
          </div>
          <div className="flex-1 min-h-24 -mx-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
                <defs>
                  <linearGradient id={`fleet-fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color.stroke} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={color.stroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="timestamp" type="number" domain={["dataMin", "dataMax"]} hide />
                <YAxis domain={["dataMin", "dataMax"]} hide />
                <Tooltip
                  cursor={{ stroke: color.stroke, strokeOpacity: 0.4 }}
                  content={({ active, payload }) => {
                    const point = active ? payload?.[0]?.payload : undefined;
                    if (!point) return null;
                    return (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] shadow-md">
                        <div className="font-semibold">{formatValue(metric, point.value, settings.unitSystem)}</div>
                        <div className="text-slate-300">{formatDate(new Date(point.timestamp), true)}</div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke={color.stroke}
                  strokeWidth={2}
                  fill={`url(#fleet-fill-${metric})`}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </DashboardTile>
  );
}
