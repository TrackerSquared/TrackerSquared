import { useMemo, useState, type ReactNode } from "react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from "recharts";
import { listDataPoints } from "../../api/datapoints";
import { useQuery } from "../../hooks/useQuery";
import { useSettings } from "../../context/SettingsContext";
import type { BonusConversionTarget, QueryRange, Resolution, Stats, Tracker, TrackerDataPoint } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatBuffer, formatDate, formatDeltaBytes, formatDeltaNumber } from "../../utils/format";
import { fleetSeriesByTracker, stackFleet, type FleetMetric, type StackKey } from "../../utils/fleetSeries";
import { trackerLabel } from "../../utils/trackers";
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

// Trackers drawn on their own in the breakdown; the rest share "Others".
const STACK_TOP = 6;

// Categorical colours for the breakdown, in a fixed order, each stepped for
// light and dark; "Others" is neutral. Set as CSS variables on the chart so
// the SVG can use them. Full class names so Tailwind can find them.
const SERIES_VARS =
  "[--series-0:#2a78d6] [--series-1:#eb6834] [--series-2:#1baf7a] [--series-3:#eda100] [--series-4:#e87ba4] [--series-5:#6250d6] [--series-others:#94a3b8] [--series-gap:#ffffff] " +
  "dark:[--series-0:#3987e5] dark:[--series-1:#d95926] dark:[--series-2:#199e70] dark:[--series-3:#c98500] dark:[--series-4:#d55181] dark:[--series-5:#9085e9] dark:[--series-others:#64748b] dark:[--series-gap:#0f172a]";

// Each tracker keeps its colour whatever its rank: colours go to the shown
// trackers in id order, so switching metric or range rarely repaints one.
function seriesColours(keys: StackKey[]): Map<StackKey, string> {
  const ids = keys.filter((k): k is number => k !== "others").sort((a, b) => a - b);
  const colours = new Map<StackKey, string>(ids.map((id, i) => [id, `var(--series-${i})`]));
  colours.set("others", "var(--series-others)");
  return colours;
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
// it adds the range's dates, high and low; from eight wide and seven tall the
// chart breaks the total down by tracker (the biggest six, then the rest).
//
// Short tiles show the key figures instead: the total now, the change, and
// the range's high and low.
export function FleetHistoryWidget({ trackersWithStats, range, size }: WidgetProps) {
  const { settings } = useSettings();
  const [choice, setChoice] = useState<Choice>("buffer");
  const metric: FleetMetric = choice === "buffer" && settings.combineBonusAndBuffer ? "effectiveBuffer" : choice;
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
  const { baseline, targets, trackers } = useMemo(() => {
    const baseline = new Map<number, Partial<Stats>>();
    const targets = new Map<number, BonusConversionTarget>();
    const trackers = new Map<number, Tracker>();
    for (const { tracker, stats } of trackersWithStats) {
      trackers.set(tracker.id, tracker);
      if (stats) baseline.set(tracker.id, stats.previous);
      const target = tracker.definition?.bonus_conversion?.upload;
      if (target) targets.set(tracker.id, target);
    }
    return { baseline, targets, trackers };
  }, [trackersWithStats]);

  const byTracker = useMemo(
    () => (span && from != null && data ? fleetSeriesByTracker(data, metric, span.bucketMs, from, baseline, targets) : []),
    [data, metric, span, from, baseline, targets]
  );
  const series = useMemo(
    () => byTracker.map(({ timestamp, values }) => ({ timestamp, value: [...values.values()].reduce((a, b) => a + b, 0) })),
    [byTracker]
  );
  const breakdown = atLeast(size, { w: 8, h: 7 });
  const stack = useMemo(() => (breakdown ? stackFleet(byTracker, STACK_TOP) : null), [breakdown, byTracker]);
  const colours = useMemo(() => seriesColours(stack?.keys ?? []), [stack]);

  const latest = series.at(-1)?.value;
  const change = latest != null && series.length > 1 ? latest - series[0].value : null;
  const delta = change == null ? null : formatChange(metric, change, settings.unitSystem);
  const range_ = extremes(series);
  const color = COLORS[choice];
  const fmt = (v: number) => formatValue(metric, v, settings.unitSystem);
  const nameOf = (key: StackKey) => {
    if (key === "others") return "Others";
    const tracker = trackers.get(key);
    return tracker ? trackerLabel(tracker) : `#${key}`;
  };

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
          <div className={`flex-1 min-h-0 -mx-1 ${SERIES_VARS}`}>
            <ResponsiveContainer width="100%" height="100%">
              {stack ? (
                <AreaChart data={stack.rows} margin={{ top: 4, right: 4, bottom: 0, left: 4 }} stackOffset="sign">
                  <XAxis dataKey="timestamp" type="number" domain={["dataMin", "dataMax"]} hide />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ stroke: "#94a3b8", strokeOpacity: 0.5 }}
                    content={({ active, payload }) => {
                      const row = active ? payload?.[0]?.payload : undefined;
                      if (!row) return null;
                      const total = stack.keys.reduce<number>((sum, k) => sum + (row[String(k)] ?? 0), 0);
                      return (
                        <Tip>
                          <div className="text-slate-300">{formatDate(new Date(row.timestamp), true)}</div>
                          {[...stack.keys].reverse().map((k) => (
                            <div key={k} className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-sm" style={{ background: colours.get(k) }} />
                              <span className="flex-1">{nameOf(k)}</span>
                              <span className="font-semibold tabular-nums">{fmt(row[String(k)] ?? 0)}</span>
                            </div>
                          ))}
                          <div className="flex justify-between gap-3 pt-0.5 border-t border-slate-700 font-semibold">
                            <span>Total</span>
                            <span className="tabular-nums">{fmt(total)}</span>
                          </div>
                        </Tip>
                      );
                    }}
                  />
                  {stack.keys.map((k) => (
                    <Area
                      key={k}
                      type="monotone"
                      dataKey={String(k)}
                      name={nameOf(k)}
                      stackId="fleet"
                      stroke="var(--series-gap)"
                      strokeWidth={1}
                      fill={colours.get(k)}
                      fillOpacity={0.9}
                      isAnimationActive={false}
                    />
                  ))}
                </AreaChart>
              ) : (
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
              )}
            </ResponsiveContainer>
          </div>
          {wide && (
            <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400 dark:text-slate-500">
              <span className="shrink-0">{formatDate(new Date(series[0].timestamp))}</span>
              {stack && (
                <span className={`min-w-0 flex flex-wrap justify-center gap-x-3 gap-y-0.5 ${SERIES_VARS}`}>
                  {stack.keys.map((k) => (
                    <span key={k} className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                      <span className="w-2 h-2 rounded-sm" style={{ background: colours.get(k) }} aria-hidden />
                      {nameOf(k)}
                    </span>
                  ))}
                </span>
              )}
              <span className="shrink-0">{formatDate(new Date(series.at(-1)!.timestamp))}</span>
            </div>
          )}
        </div>
      )}
    </DashboardTile>
  );
}
