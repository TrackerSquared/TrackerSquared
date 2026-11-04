interface TrackersBatchBarProps {
  selectedCount: number;
  isSyncing: boolean;
  isUpdating: boolean;
  onSyncSelected: () => void;
  onEnableSelected: () => void;
  onPauseSelected: () => void;
  onToggleProwlarrSelected: () => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
}

export function TrackersBatchBar({
  selectedCount,
  isSyncing,
  isUpdating,
  onSyncSelected,
  onEnableSelected,
  onPauseSelected,
  onToggleProwlarrSelected,
  onDeleteSelected,
  onClearSelection,
}: TrackersBatchBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-6 inset-x-0 z-40 flex justify-center px-4 pointer-events-none animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 sm:gap-3 bg-slate-900/95 text-white backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700/60 text-xs">
        {/* Selection Count Pill */}
        <div className="flex items-center gap-2 pr-2 border-r border-slate-700">
          <span className="w-5 h-5 rounded-full bg-blue-500 text-white font-bold flex items-center justify-center text-[11px]">
            {selectedCount}
          </span>
          <span className="font-semibold text-slate-200 hidden sm:inline">
            selected
          </span>
        </div>

        {/* Sync Selected */}
        <button
          type="button"
          onClick={onSyncSelected}
          disabled={isSyncing || isUpdating}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 hover:text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          title="Sync selected trackers"
        >
          <svg
            className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-blue-400" : "text-slate-400"}`}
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
          <span>{isSyncing ? "Syncing..." : "Sync"}</span>
        </button>

        {/* Enable Selected */}
        <button
          type="button"
          onClick={onEnableSelected}
          disabled={isUpdating}
          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-400 font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          title="Activate selected trackers"
        >
          Enable
        </button>

        {/* Pause Selected */}
        <button
          type="button"
          onClick={onPauseSelected}
          disabled={isUpdating}
          className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          title="Pause selected trackers"
        >
          Pause
        </button>

        {/* Toggle in Prowlarr */}
        <button
          type="button"
          onClick={onToggleProwlarrSelected}
          disabled={isUpdating}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-indigo-300 hover:text-indigo-200 font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          title="Toggle indexers for selected trackers in Prowlarr"
        >
          <span>📡</span>
          <span>Prowlarr</span>
        </button>

        {/* Delete Selected */}
        <button
          type="button"
          onClick={onDeleteSelected}
          disabled={isUpdating}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-600/80 hover:bg-red-600 text-white font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          title="Delete selected trackers"
        >
          <svg
            className="w-3.5 h-3.5"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"
            />
          </svg>
          <span>Delete</span>
        </button>

        {/* Deselect All */}
        <button
          type="button"
          onClick={onClearSelection}
          className="ml-1 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          title="Clear selection"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
