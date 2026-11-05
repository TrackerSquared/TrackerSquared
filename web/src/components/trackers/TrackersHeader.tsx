import type { TrackersView } from "./metricValues";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { CURRENT_PRESET, RANGE_PRESETS } from "../../utils/ranges";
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

interface TrackersHeaderProps {
  totalCount: number;
  activeCount: number;
  pausedCount: number;
  prowlarrLinkedCount: number;
  totalBuffer: number;
  totalSeeding: number;
  view: TrackersView;
  onViewChange: (view: TrackersView) => void;
  isRefreshing: boolean;
  onRefresh: () => void;
  onAddTracker: () => void;
}

export function TrackersHeader({
  totalCount,
  activeCount,
  pausedCount,
  prowlarrLinkedCount,
  totalBuffer,
  totalSeeding,
  view,
  onViewChange,
  isRefreshing,
  onRefresh,
  onAddTracker,
}: TrackersHeaderProps) {
  const { settings } = useSettings();


  const formattedBuffer =
    totalBuffer >= 0
      ? `+${bytesToString(totalBuffer, settings.unitSystem)}`
      : `-${bytesToString(Math.abs(totalBuffer), settings.unitSystem)}`;

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Trackers"
        subtitle="Manage indexers, monitor ratio health, configure Prowlarr, and run actions"
        actions={
          <>
            <RangePills<TrackersView> presets={VIEW_OPTIONS} value={view} onChange={onViewChange} />

            <RefreshButton onClick={onRefresh} busy={isRefreshing} what="trackers" />

            {/* Add Tracker Button */}
            <Button variant="primary" icon={<PlusIcon />} onClick={onAddTracker}>
              Add Tracker
            </Button>
          </>
        }
      />

      {/* KPI Metric Summary Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Total Trackers
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{totalCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">configured</span>
          </div>
        </Card>

        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Active
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{activeCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">active</span>
          </div>
        </Card>

        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Paused
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-lg font-bold ${pausedCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"}`}>
              {pausedCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">disabled</span>
          </div>
        </Card>

        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Prowlarr
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{prowlarrLinkedCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">linked</span>
          </div>
        </Card>

        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Total Buffer
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span
              className={`text-lg font-bold truncate ${
                totalBuffer >= 0 ? "text-sky-600 dark:text-sky-400" : "text-amber-600 dark:text-amber-400"
              }`}
              title={formattedBuffer}
            >
              {formattedBuffer}
            </span>
          </div>
        </Card>

        <Card className="p-3">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Total Seeding
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {totalSeeding.toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">torrents</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
