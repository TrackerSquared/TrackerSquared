import type { QueryRange } from "../../types/tracker";
import { bytesToString } from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";

interface TrackersHeaderProps {
  totalCount: number;
  activeCount: number;
  pausedCount: number;
  prowlarrLinkedCount: number;
  totalBuffer: number;
  totalSeeding: number;
  range: QueryRange;
  onRangeChange: (range: QueryRange) => void;
  isSyncingAll: boolean;
  // Results received so far from the streamed sync.
  syncProgress: number;
  syncFeedback: string | null;
  // One line per failed source, shown under the summary.
  syncFeedbackDetails?: string;
  onSyncAll: () => void;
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
  isSyncingAll,
  syncProgress,
  syncFeedback,
  syncFeedbackDetails,
  onSyncAll,
  onAddTracker,
}: TrackersHeaderProps) {
  const { settings } = useSettings();

  const rangeOptions: { value: QueryRange; label: string; title: string }[] = [
    { value: "1d", label: "24h", title: "Last 24 Hours" },
    { value: "1w", label: "7d", title: "Last 7 Days (Default)" },
    { value: "1m", label: "30d", title: "Last 30 Days" },
  ];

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
          {/* Time Horizon Range Pill Selector */}
          <div className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-slate-800/90 rounded-xl border border-slate-200/60 dark:border-slate-700/60 shadow-2xs">
            {rangeOptions.map((opt) => {
              const isActive = range === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onRangeChange(opt.value)}
                  title={opt.title}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                    isActive
                      ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Sync All Button with Feedback */}
          <div className="relative">
            <button
              type="button"
              onClick={onSyncAll}
              disabled={isSyncingAll || totalCount === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl shadow-2xs transition-all disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              title="Sync every enabled API and qui source on active trackers"
            >
              <svg
                className={`w-3.5 h-3.5 ${
                  isSyncingAll ? "animate-spin text-blue-600" : "text-slate-500 dark:text-slate-400"
                }`}
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
                />
              </svg>
              <span>
                {isSyncingAll
                  ? `Syncing...${syncProgress ? ` (${syncProgress})` : ""}`
                  : "Sync All"}
              </span>
            </button>

            {syncFeedback && (
              <div className="absolute right-0 top-full mt-1.5 z-20 px-2.5 py-1 bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-medium rounded-lg shadow-md border border-slate-800 dark:border-slate-700 animate-in fade-in zoom-in-95 max-w-xs">
                <div className="whitespace-nowrap">{syncFeedback}</div>
                {syncFeedbackDetails && (
                  <div className="mt-1 whitespace-pre-line text-rose-300 font-normal">{syncFeedbackDetails}</div>
                )}
              </div>
            )}
          </div>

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
