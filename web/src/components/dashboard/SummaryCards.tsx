import { useMemo, type ReactNode } from "react";
import type { UnitSystemOption } from "../../types/settings";
import { bytesToString, formatBuffer, formatDeltaBytes, formatDeltaDuration, formatDeltaNumber, formatDeltaRatio, formatDuration } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { rangeLabel } from "../../utils/ranges";
import { sumFleet, type FleetTotals } from "./fleetTotals";
import { blocksThatFit } from "./widgetSize";
import type { WidgetOptionsEditorProps, WidgetProps } from "./types";
import { PriorityList } from "./PriorityList";
import { TileMessage } from "./TileStates";
import { parseSummaryOptions, shownMetrics, type SummaryMetric } from "./summaryOptions";
import { Card } from "../ui/Card";
import { Skeleton } from "../ui/Skeleton";
import { METRIC_TONE, type MetricColorKey } from "../../utils/metricColors";

type Delta = ReturnType<typeof formatDeltaBytes>;
// A card's icon and rising-change chip are in its metric's colour (set with a
// tone- class); an alarming value turns the card to the danger colour.
const TONE_FACE = { icon: "bg-tone-soft text-tone-fg", chip: "bg-tone-soft text-tone-fg ring-1 ring-tone-line" };
const DANGER_FACE = { icon: "bg-danger-soft text-danger-fg", chip: "bg-danger-soft text-danger-strong ring-1 ring-danger-line" };

const NEUTRAL_CHIP = "bg-muted text-fg-muted";

const ICON_PATHS = {
  upload: "M4.5 10.5L12 3m0 0l7.5 7.5M12 3v18",
  download: "M19.5 13.5L12 21m0 0l-7.5-7.5M12 21V3",
  buffer:
    "M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 5.625c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125",
  ratio: "M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5",
  seedsize:
    "M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9",
  seeding: "M12 3v6m0 0 3-3m-3 3L9 6m-6 9h4.5l1.5 3h6l1.5-3H21m-18 0v3.75A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V15",
  seedtime: "M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  bonus:
    "M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z",
};

interface CardSpec {
  key: SummaryMetric;
  label: string;
  icon: string;
  // The metric whose colour the card takes.
  metric: MetricColorKey;
  // Show the value itself in the metric's colour.
  tintValue?: boolean;
  value: string;
  delta: Delta;
  // Whether a fall is bad news (danger colour) or just a change (neutral).
  fallIsBad: boolean;
  // The value itself is bad news, e.g. a negative buffer: shown in the danger colour.
  alarm?: boolean;
  aside?: ReactNode;
}

function compactPoints(points: number): string {
  if (points >= 1_000_000) return `${(points / 1_000_000).toFixed(1)}M pts`;
  if (points >= 1000) return `${Math.round(points / 1000)}k pts`;
  return `${points} pts`;
}

// Every card, most important first. A small tile shows the first few.
function buildCards(t: FleetTotals, combine: boolean, unitSystem: UnitSystemOption): CardSpec[] {
  const buffer = combine ? t.effectiveBuffer : t.buffer;
  const ratioChange = t.ratio != null && t.previousRatio != null ? t.ratio - t.previousRatio : null;
  return [
    {
      key: "buffer",
      label: "Buffer",
      icon: ICON_PATHS.buffer,
      metric: "buffer",
      alarm: buffer < 0,
      value: formatBuffer(buffer, unitSystem),
      delta: formatDeltaBytes(combine ? t.effectiveBufferDelta : t.bufferDelta, unitSystem),
      fallIsBad: true,
    },
    {
      key: "upload",
      label: "Upload",
      icon: ICON_PATHS.upload,
      metric: "upload",
      value: bytesToString(t.upload, unitSystem),
      delta: formatDeltaBytes(t.uploadDelta, unitSystem),
      fallIsBad: true,
    },
    {
      key: "download",
      label: "Download",
      icon: ICON_PATHS.download,
      metric: "download",
      value: bytesToString(t.download, unitSystem),
      delta: formatDeltaBytes(t.downloadDelta, unitSystem),
      fallIsBad: false,
    },
    combine
      ? {
          key: "bonus",
          label: "Bonus buffer",
          icon: ICON_PATHS.bonus,
          metric: "bonus_points",
          tintValue: true,
          value: bytesToString(t.bonusBuffer, unitSystem),
          delta: formatDeltaBytes(t.bonusBufferDelta, unitSystem),
          fallIsBad: true,
          aside: (
            <span title={`${t.bonusPoints.toLocaleString()} raw bonus points`}>{compactPoints(t.bonusPoints)}</span>
          ),
        }
      : {
          key: "bonus",
          label: "Bonus points",
          icon: ICON_PATHS.bonus,
          metric: "bonus_points",
          tintValue: true,
          value: t.bonusPoints.toLocaleString(),
          delta: formatDeltaNumber(t.bonusPointsDelta),
          fallIsBad: true,
        },
    {
      key: "ratio",
      label: "Ratio",
      icon: ICON_PATHS.ratio,
      metric: "ratio",
      value: t.ratio == null ? "∞" : t.ratio.toFixed(2),
      delta: formatDeltaRatio(ratioChange),
      fallIsBad: true,
    },
    {
      key: "seedsize",
      label: "Seed size",
      icon: ICON_PATHS.seedsize,
      metric: "seedsize",
      value: bytesToString(t.seedsize, unitSystem),
      delta: formatDeltaBytes(t.seedsizeDelta, unitSystem),
      fallIsBad: false,
    },
    {
      key: "seeding",
      label: "Seeding",
      icon: ICON_PATHS.seeding,
      metric: "seeding",
      value: t.seeding.toLocaleString(),
      delta: formatDeltaNumber(t.seedingDelta),
      fallIsBad: false,
    },
    {
      key: "seedtime",
      label: "Avg seedtime",
      icon: ICON_PATHS.seedtime,
      metric: "average_seedtime",
      value: formatDuration(t.avgSeedtime),
      delta: formatDeltaDuration(t.avgSeedtimeDelta),
      fallIsBad: true,
    },
  ];
}

// While loading, the card keeps its label and icon (they don't depend on the
// data) and shows placeholders for the value and change.
function SummaryCard({ card, label, loading = false }: { card: CardSpec; label: string; loading?: boolean }) {
  const alarm = card.alarm && !loading;
  const face = alarm ? DANGER_FACE : TONE_FACE;
  const value = alarm ? "text-danger-fg" : card.tintValue ? "text-tone-fg" : "text-fg";
  const chip = card.delta.isPositive
    ? TONE_FACE.chip
    : card.delta.isNegative && card.fallIsBad
    ? DANGER_FACE.chip
    : NEUTRAL_CHIP;

  return (
    <Card className={`@container min-w-0 p-4 ${METRIC_TONE[card.metric]} hover:border-line-emphasis transition-colors flex flex-col justify-between gap-2`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-fg-subtle uppercase tracking-wider truncate">
          {card.label}
        </span>
        <span className={`w-7 h-7 shrink-0 rounded-lg flex items-center justify-center ${face.icon}`}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d={card.icon} />
          </svg>
        </span>
      </div>
      <div className="min-w-0">
        {loading ? (
          <>
            <Skeleton className="h-7 @[15rem]:h-8 w-24" />
            <Skeleton className="mt-2 h-5 w-16 rounded-md" />
          </>
        ) : (
          <>
            <div className={`text-xl @[15rem]:text-2xl font-black tracking-tight truncate ${value}`}>{card.value}</div>
            <div className="mt-2 flex items-center justify-between gap-1.5 text-xs">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold whitespace-nowrap ${chip}`}>
                  {card.delta.isPositive && "↑"}
                  {card.delta.isNegative && "↓"}
                  {card.delta.text}
                </span>
                <span className="text-fg-subtle">({label})</span>
              </div>
              {card.aside && <span className="hidden @[14rem]:inline text-[11px] text-fg-subtle truncate">{card.aside}</span>}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

// The smallest a card can be and still show its value and change.
const CARD_MIN_PX = 120;

// Cards per row for a tile this many columns wide.
function cardsPerRow(w: number): number {
  if (w >= 8) return 4;
  if (w >= 4) return 2;
  return 1;
}

// Names for the settings panel. Bonus reads as either, depending on whether
// bonus is combined into buffer.
const METRIC_NAMES: Record<SummaryMetric, string> = {
  buffer: "Buffer",
  upload: "Upload",
  download: "Download",
  bonus: "Bonus buffer / points",
  ratio: "Ratio",
  seedsize: "Seed size",
  seeding: "Seeding",
  seedtime: "Average seedtime",
};

// Fleet totals with their change over the range. The tile shows as many cards
// as fit, taking the chosen metrics in order (by default: buffer, upload,
// download, bonus, ratio, seed size, seeding, average seedtime).
export function SummaryCards({ trackersWithStats, loading, range, size, options }: WidgetProps) {
  const { settings } = useSettings();
  const cards = useMemo(() => {
    const all = buildCards(sumFleet(trackersWithStats), settings.combineBonusAndBuffer, settings.unitSystem);
    const byKey = new Map(all.map((c) => [c.key, c]));
    return shownMetrics(parseSummaryOptions(options)).map((key) => byKey.get(key)!);
  }, [trackersWithStats, settings.combineBonusAndBuffer, settings.unitSystem, options]);
  const label = rangeLabel(range);
  const perRow = cardsPerRow(size.w);
  const shown = cards.slice(0, perRow * blocksThatFit(size.h, CARD_MIN_PX));

  if (shown.length === 0) {
    return (
      <Card className="h-full">
        <TileMessage>No metrics chosen. Use Customise to pick some.</TileMessage>
      </Card>
    );
  }

  // Columns no wider than the cards need, so a lone card isn't stretched.
  const cols = Math.min(perRow, shown.length);
  return (
    <div
      className="grid h-full gap-4"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${Math.ceil(shown.length / cols)}, minmax(0, 1fr))`,
      }}
    >
      {shown.map((card) => (
        <SummaryCard key={card.key} card={card} label={label} loading={loading} />
      ))}
    </div>
  );
}

// Choose which metrics the summary shows and in what order. The tile shows as
// many as fit, from the top.
export function SummaryOptionsEditor({ options, onChange }: WidgetOptionsEditorProps) {
  const { metrics } = parseSummaryOptions(options);
  const save = (next: typeof metrics) => onChange({ ...options, metrics: next });
  return (
    <div className="space-y-3">
      <p className="text-xs text-fg-muted">
        Tick the metrics to show and drag them into order. The tile shows as many as fit, from the top.
      </p>
      <PriorityList
        items={metrics.map((m) => ({ key: m.key, label: METRIC_NAMES[m.key], shown: m.shown }))}
        onReorder={(keys) => save(keys.map((key) => metrics.find((m) => m.key === key)!))}
        onToggle={(key, shown) => save(metrics.map((m) => (m.key === key ? { ...m, shown } : m)))}
      />
    </div>
  );
}
