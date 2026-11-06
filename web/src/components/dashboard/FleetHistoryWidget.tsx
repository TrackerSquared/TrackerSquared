import { queryKeys } from "../../api/queryKeys";
import { useMemo, type ReactNode } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from "recharts";
import { listDataPoints } from "../../api/datapoints";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { BonusConversionTarget, QueryRange, Resolution, Stats, TrackerDataPoint } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatBuffer, formatDate, formatDeltaBytes, formatDeltaNumber } from "../../utils/format";
import { fleetSeries, type FleetMetric } from "../../utils/fleetSeries";
import { normalizeQueryRange, rangeLabel } from "../../utils/ranges";
import { DashboardTile } from "./DashboardTile";
import { MetricToggle } from "./MetricToggle";
import { TileMessage, TileSkeleton } from "./TileStates";
import { StatCards, type Stat } from "./StatCards";
import { atLeast, showsStatCards } from "./widgetSize";
import type { WidgetProps } from "./types";

const HOUR = 3600_000;

// How finely to sample each dashboard range.
const SAMPLING: Partial<Record<QueryRange, { resolution: Resolution; bucketMs: number }>> = {
  "1d": { resolution: "1h", bucketMs: HOUR },
  "1w": { resolution: "6h", bucketMs: 6 * HOUR },
  "1M": { resolution: "1d", bucketMs: 24 * HOUR },
};

// What the toggle offers. "buffer" includes converted bonus points when the
// combine-bonus-and-buffer setting is on, like the summary's Buffer card.
type Choice = Exclude<FleetMetric, "effectiveBuffer">;

function choices(combine: boolean): { value: Choice; label: string; title: string }[] {
  return [
    {
      value: "buffer",
      label: "Buf",
      title: combine ? "Buffer, including bonus points converted to upload" : "Buffer: upload minus download",
    },
    { value: "upload", label: "Up", title: "Upload" },
    { value: "bonus", label: "BP", title: "Bonus points" },
  ];
}

const CHOICES = choices(false).map((c) => c.value);

function parseChoice(options: WidgetProps["options"]): Choice {
  const metric = options?.metric;
  return CHOICES.find((c) => c === metric) ?? "buffer";
}

// Full class names and colours per choice.
const COLORS: Record<Choice, { stroke: string; text: string }> = {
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
  if (metric === "buffer" || metric === "effectiveBuffer") return formatBuffer(value, unitSystem);
  return bytesToString(value, unitSystem);
}

function formatChange(metric: FleetMetric, change: number, unitSystem: UnitSystemOption) {
  return metric === "bonus" ? formatDeltaNumber(Math.round(change)) : formatDeltaBytes(change, unitSystem);
}

interface Extremes {
  high: { value: number; timestamp: number };
  low: { value: number; timestamp: number };
}

function extremes(series: { timestamp: number; value: number }[]): Extremes | null {
  if (series.length === 0) return null;
  let high = series[0];
  let low = series[0];
  for (const p of series) {
    if (p.value > high.value) high = p;
    if (p.value < low.value) low = p;
  }
  return { high, low };
}

function Tip({ children }: { children: ReactNode }) {
  return <div className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] shadow-md space-y-0.5">{children}</div>;
}

// The fleet's total buffer, upload or bonus over the range: the latest figure,
// how much it moved, and a sparkline of the way there. From six columns wide
// it adds the range's dates, high and low.
//
// Short tiles show the key figures instead: the total now, the change, and
// the range's high and low.
export function FleetHistoryWidget({ trackersWithStats, range, size, options, onOptionsChange }: WidgetProps) {
  const { settings } = useSettings();
  // The chosen metric is kept in the widget's options, with the layout.
  const choice = parseChoice(options);
  const setChoice = (metric: Choice) => onOptionsChange({ ...options, metric });
  const metric: FleetMetric = choice === "buffer" && settings.combineBonusAndBuffer ? "effectiveBuffer" : choice;
  const span = SAMPLING[normalizeQueryRange(range)];

  // Start where the server's stats for this range start, so the sparkline and
  // the baseline below line up with the rest of the dashboard. The server works
  // the start out as "now minus range", so it moves on every stats refetch; the
  // key names only the range, and the fetch reads the start when it runs.
  const from = trackersWithStats.find((t) => t.stats)?.stats?.start.getTime() ?? null;
  const { data, isLoading, error } = useQuery<TrackerDataPoint[]>(
    queryKeys.datapoints.fleet(range),
    () => listDataPoints({ resolution: span!.resolution, from: new Date(from!), limit: 5000 }),
    { staleTimeMs: 180_000, enabled: Boolean(span) && from != null, keepPreviousData: true }
  );

  // Each tracker's values when the range began, from the same stats the rest
  // of the dashboard uses, so the change here matches the summary.
  const { baseline, targets } = useMemo(() => {
    const baseline = new Map<number, Partial<Stats>>();
    const targets = new Map<number, BonusConversionTarget>();
    for (const { tracker, stats } of trackersWithStats) {
      if (stats) baseline.set(tracker.id, stats.previous);
      const target = tracker.definition?.bonus_conversion?.upload;
      if (target) targets.set(tracker.id, target);
    }
    return { baseline, targets };
  }, [trackersWithStats]);

  const series = useMemo(
    () => (span && from != null && data ? fleetSeries(data, metric, span.bucketMs, from, baseline, targets) : []),
    [data, metric, span, from, baseline, targets]
  );

  const latest = series.at(-1)?.value;
  const change = latest != null && series.length > 1 ? latest - series[0].value : null;
  const delta = change == null ? null : formatChange(metric, change, settings.unitSystem);
  const range_ = extremes(series);
  const color = COLORS[choice];
  const fmt = (v: number) => formatValue(metric, v, settings.unitSystem);
  const figures: Stat[] =
    latest == null
      ? []
      : [
          { key: "now", label: "Now", value: fmt(latest), detail: "fleet total" },
          ...(delta
            ? [
                {
                  key: "change",
                  label: "Change",
                  value: delta.text,
                  detail: `over ${rangeLabel(range)}`,
                  tone: delta.isPositive ? ("good" as const) : delta.isNegative ? ("bad" as const) : ("default" as const),
                },
              ]
            : []),
          ...(range_
            ? [
                { key: "high", label: "High", value: fmt(range_.high.value), detail: formatDate(new Date(range_.high.timestamp)) },
                { key: "low", label: "Low", value: fmt(range_.low.value), detail: formatDate(new Date(range_.low.timestamp)) },
              ]
            : []),
        ];

  const short = showsStatCards(size);
  const wide = atLeast(size, { w: 6 });

  return (
    <DashboardTile
      title="Fleet history"
      icon={PULSE_ICON}
      iconClassName={color.text}
      badge={<span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{rangeLabel(range)}</span>}
      actions={<MetricToggle options={choices(settings.combineBonusAndBuffer)} value={choice} onChange={setChoice} />}
      flush={short}
    >
      {!span || from == null ? (
        <TileMessage>No history for this range.</TileMessage>
      ) : isLoading && !data ? (
        <TileSkeleton rows={2} />
      ) : error ? (
        <TileMessage tone="error">Couldn't load history.</TileMessage>
      ) : series.length === 0 ? (
        <TileMessage>No data in this range yet.</TileMessage>
      ) : short ? (
        <StatCards stats={figures} w={size.w} />
      ) : (
        <div className="h-full flex flex-col gap-2">
          <div className="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap">
            <span className="text-2xl font-black tracking-tight text-slate-900 dark:text-slate-100">{fmt(latest!)}</span>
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
            {wide && range_ && (
              <span className="ml-auto text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                High <span className="font-semibold text-slate-700 dark:text-slate-200">{fmt(range_.high.value)}</span>
                {" · "}Low <span className="font-semibold text-slate-700 dark:text-slate-200">{fmt(range_.low.value)}</span>
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0 -mx-1">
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
                        <Tip>
                          <div className="font-semibold">{fmt(point.value)}</div>
                          <div className="text-slate-300">{formatDate(new Date(point.timestamp), true)}</div>
                        </Tip>
                      );
                    }}
                  />
                  <Area type="monotone" dataKey="value" stroke={color.stroke} strokeWidth={2} fill={`url(#fleet-fill-${metric})`} isAnimationActive={false} />
                </AreaChart>
            </ResponsiveContainer>
          </div>
          {wide && (
            <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400 dark:text-slate-500">
              <span className="shrink-0">{formatDate(new Date(series[0].timestamp))}</span>
              <span className="shrink-0">{formatDate(new Date(series.at(-1)!.timestamp))}</span>
            </div>
          )}
        </div>
      )}
    </DashboardTile>
  );
}
