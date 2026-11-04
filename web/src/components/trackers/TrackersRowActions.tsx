import { useState, useRef } from "react";
import { useTrackerActions } from "../../hooks/useTrackerActions";
import { useUserscripts } from "../../hooks/useUserscripts";
import { UserscriptDrawer } from "../../ui/UserscriptDrawer";
import { useUserscriptInstall } from "../../hooks/useUserscriptInstall";
import type { Source, Tracker } from "../../types/tracker";
import { formatDate } from "../../utils/format";
import { formatCooldown } from "../../utils/binaryUnits";
import { DATA_SOURCES, SOURCE_LABELS } from "../../utils/sources";

interface TrackersRowActionsProps {
  tracker: Tracker;
  sources: Source[];
  onEditTracker: () => void;
  onEditCredentials: () => void;
  onToast: (toast: { type: "success" | "error"; title: string; message: string }) => void;
}

export function TrackersRowActions({
  tracker,
  sources,
  onEditTracker,
  onEditCredentials,
  onToast,
}: TrackersRowActionsProps) {
  const { actions, isLoading, runningActionId, executeAction } = useTrackerActions(
    tracker.id
  );
  const { hasUserscript } = useUserscripts();
  const userscript = useUserscriptInstall();

  const handleOpenUserscript = () => {
    userscript.install(tracker.slug, tracker.name);
  };

  const [confirmingActionId, setConfirmingActionId] = useState<string | null>(null);
  const confirmTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleActionClick = async (actionId: string, actionName: string) => {
    // Require two clicks if confirming
    if (confirmingActionId !== actionId) {
      if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
      setConfirmingActionId(actionId);
      confirmTimeoutRef.current = setTimeout(() => {
        setConfirmingActionId(null);
      }, 4000);
      return;
    }

    if (confirmTimeoutRef.current) clearTimeout(confirmTimeoutRef.current);
    setConfirmingActionId(null);

    const result = await executeAction(actionId);
    if (result.success) {
      onToast({
        type: "success",
        title: "Action Executed",
        message: `Successfully executed "${actionName}".`,
      });
    } else {
      onToast({
        type: "error",
        title: "Action Failed",
        message: result.message || `Failed to execute "${actionName}".`,
      });
    }
  };

  const enabledSources = DATA_SOURCES.flatMap((name) => sources.filter((s) => s.source === name));

  return (
    <div className="space-y-4">
      {/* Tracker Configuration & Metadata Card */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            Configuration
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {hasUserscript(tracker.slug) && (
              <button
                type="button"
                onClick={handleOpenUserscript}
                className="px-2 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60 rounded-lg transition-colors cursor-pointer shadow-2xs"
                title="Open userscript"
              >
                Userscript ↗
              </button>
            )}
            <button
              type="button"
              onClick={onEditTracker}
              className="px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Edit Tracker
            </button>
            <button
              type="button"
              onClick={onEditCredentials}
              className="px-2 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg transition-colors cursor-pointer"
            >
              Edit Credentials
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="col-span-2">
            <span className="text-slate-400 dark:text-slate-500 block text-[11px]">Sources</span>
            {enabledSources.length === 0 ? (
              <span className="font-semibold text-amber-700 dark:text-amber-300">None enabled</span>
            ) : (
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {enabledSources
                  .map((s) => `${SOURCE_LABELS[s.source]} every ${formatCooldown(s.frequency)}`)
                  .join(" · ")}
              </span>
            )}
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block text-[11px]">Joined Date</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {formatDate(tracker.join_date ?? undefined)}
            </span>
          </div>
          <div>
            <span className="text-slate-400 dark:text-slate-500 block text-[11px]">Website</span>
            {tracker.url ? (
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline truncate block font-medium"
              >
                {tracker.url.replace(/^https?:\/\//, "")}
              </a>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Custom Tracker Actions Section */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            Tracker Actions
          </span>
          {actions.length > 0 && (
            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
              {actions.length} {actions.length === 1 ? "action" : "actions"}
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="h-12 bg-slate-100 dark:bg-slate-800 rounded-xl animate-pulse" />
        ) : actions.length === 0 ? (
          <div className="p-3 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs text-slate-500 dark:text-slate-400 text-center">
            No custom definition actions available for this tracker.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {actions.map((act) => {
              const isConfirming = confirmingActionId === act.id;
              const isRunning = runningActionId === act.id;

              return (
                <div
                  key={act.id}
                  className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 shadow-2xs flex flex-col justify-between gap-2"
                >
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">{act.name}</h4>
                    {act.description && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {act.description}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={isRunning || !tracker.is_active}
                      onClick={() => handleActionClick(act.id, act.name)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50 ${
                        isConfirming
                          ? "bg-amber-600 text-white hover:bg-amber-700 animate-pulse"
                          : "bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
                      }`}
                    >
                      {isRunning ? (
                        <span className="inline-flex items-center gap-1">
                          <svg
                            className="w-3 h-3 animate-spin text-white dark:text-slate-900"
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
                          Executing...
                        </span>
                      ) : isConfirming ? (
                        "Click to Confirm"
                      ) : (
                        "Run Action"
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Userscript Modal */}
      <UserscriptDrawer {...userscript.drawerProps} />
    </div>
  );
}
