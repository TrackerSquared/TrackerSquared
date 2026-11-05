import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useSettings } from "../../context/SettingsContext";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatBuffer, formatDeltaBytes, formatDeltaNumber, formatDeltaRatio } from "../../utils/format";
import { rangeLabel } from "../../utils/ranges";
import { trackerLabel, trackerPath } from "../../utils/trackers";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { DashboardTile } from "./DashboardTile";
import { TileMessage } from "./TileStates";
import { FittedList } from "./FittedList";
import { StatCards, type Stat } from "./StatCards";
import { atLeast, showsStatCards } from "./widgetSize";
import { MetricToggle } from "./MetricToggle";
import { rankMovers, splitMovers, type Mover, type MoverMetric } from "./movers";
import type { WidgetProps } from "./types";

// What the toggle offers. "buffer" includes converted bonus points when the
// combine-bonus-and-buffer setting is on, like the summary's Buffer card.
type Choice = Exclude<MoverMetric, "effectiveBuffer">;

function choices(combine: boolean): { value: Choice; label: string; title: string }[] {
  return [
    { value: "upload", label: "Up", title: "Upload" },
    {
      value: "buffer",
      label: "Buf",
      title: combine ? "Buffer, including bonus points converted to upload" : "Buffer: upload minus download",
    },
    { value: "bonus", label: "BP", title: "Bonus points" },
    { value: "ratio", label: "Ratio", title: "Ratio" },
  ];
}

const CHART_ICON = (
  <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18 9 11.25l4.306 4.306a11.95 11.95 0 0 1 5.814-5.518l2.74-1.22m0 0-5.94-2.281m5.94 2.28-2.28 5.941" />
  </svg>
);

function formatChange(metric: MoverMetric, change: number, unitSystem: UnitSystemOption): string {
  if (metric === "ratio") return formatDeltaRatio(change).text;
  if (metric === "bonus") return formatDeltaNumber(Math.round(change)).text;
  return formatDeltaBytes(change, unitSystem).text;
}

function formatValue(metric: MoverMetric, value: number, unitSystem: UnitSystemOption): string {
  if (metric === "ratio") return value.toFixed(2);
  if (metric === "bonus") return Math.round(value).toLocaleString();
  if (metric === "upload") return bytesToString(value, unitSystem);
  return formatBuffer(value, unitSystem);
}

function formatPct(pct: number): string {
  const abs = Math.abs(pct * 100);
  return `${pct > 0 ? "+" : "-"}${abs >= 10 ? Math.round(abs) : abs.toFixed(1)}%`;
}

const changeClass = (rising: boolean) => (rising ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400");

// One mover: the tracker and its change, with a bar against the biggest
// change. Detailed rows add the value now and the change in percent.
function MoverLine({ mover, metric, biggest, detailed }: { mover: Mover; metric: MoverMetric; biggest: number; detailed: boolean }) {
  const { settings } = useSettings();
  const { tracker, change, current, pct } = mover;
  const rising = change > 0;
  return (
    <Link to={trackerPath(tracker)} className="group flex items-center gap-2.5 min-w-0 w-full">
      <TrackerAvatar slug={tracker.slug} name={tracker.name} label={tracker.definition?.abbr} size="xs" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200 truncate group-hover:underline">{trackerLabel(tracker)}</span>
          {detailed && current != null && (
            <span className="ml-auto truncate text-[11px] text-slate-400 dark:text-slate-500" title="Now">
              {formatValue(metric, current, settings.unitSystem)}
            </span>
          )}
          <span className={`shrink-0 font-bold tabular-nums ${changeClass(rising)}`}>{formatChange(metric, change, settings.unitSystem)}</span>
          {detailed && (
            <span className={`w-12 shrink-0 text-right text-[11px] tabular-nums ${changeClass(rising)}`}>{pct != null && formatPct(pct)}</span>
          )}
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full ${rising ? "bg-emerald-500" : "bg-rose-500"}`}
            style={{ width: `${biggest > 0 ? Math.max(4, (Math.abs(change) / biggest) * 100) : 0}%` }}
          />
        </div>
      </div>
    </Link>
  );
}

// The trackers whose chosen metric changed most over the range, either way,
// one per row of height, with bars scaled to the biggest change. From six
// columns wide each row adds the value now and the change in percent; from
// eight, risers and fallers sit side by side (when there are both).
//
// Short tiles show the key figures instead: the top riser and faller, and
// how many trackers went each way.
export function MoversWidget({ trackersWithStats, range, size }: WidgetProps) {
  const { settings } = useSettings();
  const [choice, setChoice] = useState<Choice>("buffer");
  const metric: MoverMetric = choice === "buffer" && settings.combineBonusAndBuffer ? "effectiveBuffer" : choice;
  const movers = useMemo(() => rankMovers(trackersWithStats, metric), [trackersWithStats, metric]);
  const { rising, falling } = useMemo(() => splitMovers(movers), [movers]);
  const biggest = Math.abs(movers[0]?.change ?? 0);
  const split = atLeast(size, { w: 8 }) && rising.length > 0 && falling.length > 0;
  const detailed = atLeast(size, { w: 6 });

  const card = (key: string, label: string, m: Mover | undefined): Stat[] =>
    m
      ? [
          {
            key,
            label,
            value: formatChange(metric, m.change, settings.unitSystem),
            detail: `${trackerLabel(m.tracker)}${m.pct != null ? ` · ${formatPct(m.pct)}` : ""}`,
            tone: m.change > 0 ? "good" : "bad",
            to: trackerPath(m.tracker),
          },
        ]
      : [];
  const figures: Stat[] = [
    ...card("topRise", "Top riser", rising[0]),
    ...card("topFall", "Top faller", falling[0]),
    { key: "rising", label: "Rising", value: rising.length, detail: "trackers up", tone: rising.length > 0 ? "good" : "default" },
    { key: "falling", label: "Falling", value: falling.length, detail: "trackers down", tone: falling.length > 0 ? "bad" : "default" },
  ];

  const list = (items: Mover[]) => (
    <FittedList items={items} h={size.h} rowsFor={split ? Math.max(rising.length, falling.length) : items.length} render={(m) => <MoverLine mover={m} metric={metric} biggest={biggest} detailed={detailed && !split} />} />
  );

  return (
    <DashboardTile
      title="Biggest movers"
      icon={CHART_ICON}
      iconClassName="text-emerald-600 dark:text-emerald-400"
      badge={<span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">{rangeLabel(range)}</span>}
      actions={<MetricToggle options={choices(settings.combineBonusAndBuffer)} value={choice} onChange={setChoice} />}
      flush
    >
      {movers.length === 0 ? (
        <TileMessage>Nothing changed in this range.</TileMessage>
      ) : showsStatCards(size) ? (
        <StatCards stats={figures} w={size.w} />
      ) : split ? (
        <div className="grid grid-cols-2 h-full divide-x divide-slate-100 dark:divide-slate-800">
          <div className="min-w-0 h-full">{list(rising)}</div>
          <div className="min-w-0 h-full">{list(falling)}</div>
        </div>
      ) : (
        list(movers)
      )}
    </DashboardTile>
  );
}
