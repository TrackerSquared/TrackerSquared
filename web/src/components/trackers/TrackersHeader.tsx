import type { QueryRange } from "../../types/tracker";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { rangePresetsWithDefault } from "../../utils/ranges";
import { RangePills } from "../common/RangePills";
import { RefreshButton } from "../common/RefreshButton";

interface TrackersHeaderProps {
  totalCount: number;
  activeCount: number;
  pausedCount: number;
  prowlarrLinkedCount: number;
  totalBuffer: number;
  totalSeeding: number;
  range: QueryRange;
  onRangeChange: (range: QueryRange) => void;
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
  range,
  onRangeChange,
  isRefreshing,
  onRefresh,
  onAddTracker,
}: TrackersHeaderProps) {
  const { settings } = useSettings();

  const rangeOptions = rangePresetsWithDefault(settings.defaultDashboardRange);

  const formattedBuffer =
    totalBuffer >= 0
      ? `+${bytesToString(totalBuffer, settings.unitSystem)}`
      : `-${bytesToString(Math.abs(totalBuffer), settings.unitSystem)}`;

  return (
    <div className="space-y-4">
      {/* Top Title & Actions Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Trackers
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage indexers, monitor ratio health, configure Prowlarr, and run actions
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <RangePills presets={rangeOptions} value={range} onChange={onRangeChange} />

          <RefreshButton onClick={onRefresh} busy={isRefreshing} what="trackers" />

          {/* Add Tracker Button */}
          <button
            type="button"
            onClick={onAddTracker}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <span className="text-sm leading-none font-bold">+</span>
            <span>Add Tracker</span>
          </button>
        </div>
      </div>

      {/* KPI Metric Summary Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Total Trackers
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">{totalCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">configured</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Active
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{activeCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">active</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Paused
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-lg font-bold ${pausedCount > 0 ? "text-amber-600 dark:text-amber-400" : "text-slate-700 dark:text-slate-300"}`}>
              {pausedCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">disabled</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Prowlarr
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">{prowlarrLinkedCount}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">linked</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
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
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs">
          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
            Total Seeding
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {totalSeeding.toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">torrents</span>
          </div>
        </div>
      </div>
    </div>
  );
}
