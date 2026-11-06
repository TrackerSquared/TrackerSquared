import { useMemo } from "react";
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
import { PageHeader } from "../ui/PageHeader";
import { StatCard } from "../ui/StatCard";

// Current, then the ranges, which switch every column to its change.
const VIEW_OPTIONS = [
  CURRENT_PRESET,
  ...RANGE_PRESETS.map((p) => ({ ...p, title: `Change over the ${p.title.toLowerCase()}` })),
] as { value: TrackersView; label: string; title: string }[];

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
  // Nothing has loaded yet: the figures show placeholders.
  isLoading?: boolean;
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
  isLoading = false,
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
          isLoading={isLoading}
          label="Trackers"
          value={trackersWithStats.length.toLocaleString()}
          detail={counts.paused > 0 ? `${counts.paused} paused` : undefined}
        />

        <StatCard
          isLoading={isLoading}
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
          isLoading={isLoading}
          label={combine ? "Buffer (incl. bonus)" : "Buffer"}
          value={formatBuffer(buffer, units)}
          tone={buffer > 0 ? "good" : buffer < 0 ? "bad" : "default"}
          detail={view === "current" ? undefined : `${formatDeltaBytes(bufferChange, units).text} over ${rangeLabel(view)}`}
        />

        <StatCard
          isLoading={isLoading}
          label="Seeding"
          value={totals.seeding.toLocaleString()}
          detail={totals.seedsize > 0 ? bytesToString(totals.seedsize, units) : undefined}
        />
      </div>
    </div>
  );
}
