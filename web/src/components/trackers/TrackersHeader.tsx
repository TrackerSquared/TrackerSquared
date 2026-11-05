import { useMemo, type ReactNode } from "react";
import type { TrackerWithStats } from "../../types/tracker";
import type { TrackersView } from "./metricValues";
import { bytesToString, formatBuffer, formatDeltaBytes } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { CURRENT_PRESET, RANGE_PRESETS, rangeLabel } from "../../utils/ranges";
import { matchesHealth } from "../../utils/sources";
import { sumFleet } from "../dashboard/fleetTotals";
import { RangePills } from "../common/RangePills";
import { RefreshButton } from "../common/RefreshButton";
import { Button } from "../ui/Button";
import { PlusIcon } from "../ui/icons";
import { Card } from "../ui/Card";
import { PageHeader } from "../ui/PageHeader";

// Current, then the ranges, which switch every column to its change.
const VIEW_OPTIONS = [
  CURRENT_PRESET,
  ...RANGE_PRESETS.map((p) => ({ ...p, title: `Change over the ${p.title.toLowerCase()}` })),
] as { value: TrackersView; label: string; title: string }[];

// The same value colours as the dashboard's stat cards.
const TONE_VALUE = {
  default: "text-slate-900 dark:text-slate-100",
  good: "text-emerald-600 dark:text-emerald-400",
  warn: "text-yellow-600 dark:text-yellow-400",
  bad: "text-red-600 dark:text-red-400",
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  // A line under the value; left out when there's nothing worth saying.
  detail?: ReactNode;
  tone?: keyof typeof TONE_VALUE;
  title?: string;
  // Makes the card a toggle button, e.g. to filter the table.
  onClick?: () => void;
  isPressed?: boolean;
}

function StatCard({ label, value, detail, tone = "default", title, onClick, isPressed }: StatCardProps) {
  const body = (
    <>
      <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
        {label}
      </span>
      <span className={`block mt-0.5 text-xl font-black tracking-tight tabular-nums truncate ${TONE_VALUE[tone]}`}>
        {value}
      </span>
      {detail && <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">{detail}</span>}
    </>
  );
  if (!onClick) {
    return (
      <Card className="p-3 min-w-0" title={title}>
        {body}
      </Card>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isPressed}
      title={title}
      className={`min-w-0 text-left p-3 rounded-2xl bg-white dark:bg-slate-900 border shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        isPressed
          ? "border-blue-400 dark:border-blue-600 ring-1 ring-blue-400/40"
          : "border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700"
      }`}
    >
      {body}
    </button>
  );
}

interface TrackersHeaderProps {
  trackersWithStats: TrackerWithStats[];
  view: TrackersView;
  onViewChange: (view: TrackersView) => void;
  // Whether the table is filtered to trackers needing attention.
  isShowingAttention: boolean;
  onToggleAttention: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onAddTracker: () => void;
}

export function TrackersHeader({
  trackersWithStats,
  view,
  onViewChange,
  isShowingAttention,
  onToggleAttention,
  isRefreshing,
  onRefresh,
  onAddTracker,
}: TrackersHeaderProps) {
  const { settings } = useSettings();
  const units = settings.unitSystem;
  const combine = settings.combineBonusAndBuffer;

  const totals = useMemo(() => sumFleet(trackersWithStats), [trackersWithStats]);

  const counts = useMemo(() => {
    let paused = 0;
    let attention = 0;
    let failing = 0;
    let stale = 0;
    for (const { tracker, sources } of trackersWithStats) {
      if (!tracker.is_active) paused++;
      if (matchesHealth(tracker.is_active, sources, "attention")) attention++;
      if (matchesHealth(tracker.is_active, sources, "error")) failing++;
      if (matchesHealth(tracker.is_active, sources, "stale")) stale++;
    }
    return { paused, attention, failing, stale };
  }, [trackersWithStats]);

  const buffer = combine ? totals.effectiveBuffer : totals.buffer;
  const bufferChange = combine ? totals.effectiveBufferDelta : totals.bufferDelta;

  const attentionDetail = [
    counts.failing > 0 && `${counts.failing} failing`,
    counts.stale > 0 && `${counts.stale} stale`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Trackers"
        subtitle="Ratio, buffer and sync health for every tracker"
        actions={
          <>
            <RangePills<TrackersView> presets={VIEW_OPTIONS} value={view} onChange={onViewChange} />

            <RefreshButton onClick={onRefresh} busy={isRefreshing} what="trackers" />

            <Button variant="primary" icon={<PlusIcon />} onClick={onAddTracker}>
              Add Tracker
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Trackers"
          value={trackersWithStats.length.toLocaleString()}
          detail={counts.paused > 0 ? `${counts.paused} paused` : undefined}
        />

        <StatCard
          label="Needs attention"
          value={counts.attention.toLocaleString()}
          detail={attentionDetail || undefined}
          tone={counts.failing > 0 ? "bad" : counts.stale > 0 ? "warn" : "default"}
          title={isShowingAttention ? "Show all trackers" : "Show only trackers with stale or failing sources"}
          // Clickable while there's something to show, or to clear the filter.
          onClick={counts.attention > 0 || isShowingAttention ? onToggleAttention : undefined}
          isPressed={isShowingAttention}
        />

        <StatCard
          label={combine ? "Buffer (incl. bonus)" : "Buffer"}
          value={formatBuffer(buffer, units)}
          tone={buffer > 0 ? "good" : buffer < 0 ? "bad" : "default"}
          detail={view === "current" ? undefined : `${formatDeltaBytes(bufferChange, units).text} over ${rangeLabel(view)}`}
        />

        <StatCard
          label="Seeding"
          value={totals.seeding.toLocaleString()}
          detail={totals.seedsize > 0 ? bytesToString(totals.seedsize, units) : undefined}
        />
      </div>
    </div>
  );
}
