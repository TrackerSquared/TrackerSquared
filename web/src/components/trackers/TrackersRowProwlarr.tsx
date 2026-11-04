import { useState } from "react";
import { useTrackerProwlarr } from "../../hooks/useTrackerProwlarr";
import { CustomSelect } from "../common/CustomSelect";

interface TrackersRowProwlarrProps {
  trackerId: number;
  trackerName: string;
  onOpenLinkModal: () => void;
  onToast: (toast: { type: "success" | "error"; title: string; message: string }) => void;
}

export function TrackersRowProwlarr({
  trackerId,
  trackerName,
  onOpenLinkModal,
  onToast,
}: TrackersRowProwlarrProps) {
  const {
    indexers,
    syncProfiles,
    syncProfilesMap,
    isLoading,
    error,
    runningActionId,
    toggleIndexerActive,
    changeSyncProfile,
    toggleAllIndexers,
    unlinkIndexer,
  } = useTrackerProwlarr(trackerId);

  const [confirmingUnlinkId, setConfirmingUnlinkId] = useState<number | null>(null);

  const handleToggleActive = async (indexerId: number, currentEnable: boolean) => {
    const indexer = indexers.find((i) => i.id === indexerId);
    const name = indexer?.name || `Indexer #${indexerId}`;
    const result = await toggleIndexerActive(indexerId, currentEnable);
    if (result.success) {
      onToast({
        type: "success",
        title: currentEnable ? "Indexer Disabled" : "Indexer Enabled",
        message: `Successfully updated ${name} in Prowlarr.`,
      });
    } else {
      onToast({
        type: "error",
        title: "Failed to Update Indexer",
        message: result.message || "An error occurred while communicating with Prowlarr.",
      });
    }
    return result;
  };

  const handleChangeProfile = async (indexerId: number, newProfileId: number) => {
    const indexer = indexers.find((i) => i.id === indexerId);
    const profile = syncProfilesMap.get(newProfileId);
    const name = indexer?.name || `Indexer #${indexerId}`;
    const result = await changeSyncProfile(indexerId, newProfileId);
    if (result.success) {
      onToast({
        type: "success",
        title: "Sync Profile Updated",
        message: `Set ${name} to "${profile?.name || newProfileId}".`,
      });
    } else {
      onToast({
        type: "error",
        title: "Failed to Change Profile",
        message: result.message || "An error occurred while communicating with Prowlarr.",
      });
    }
    return result;
  };

  const handleToggleAll = async () => {
    const anyActive = indexers.some((i) => i.enable);
    const targetActive = !anyActive;
    const result = await toggleAllIndexers(targetActive);
    if (result.success) {
      onToast({
        type: "success",
        title: targetActive ? "All Indexers Enabled" : "All Indexers Disabled",
        message: `Updated ${indexers.length} indexer${indexers.length === 1 ? "" : "s"} in Prowlarr.`,
      });
    } else {
      onToast({
        type: "error",
        title: "Failed to Update Indexers",
        message: result.message || "Failed to update all indexers in Prowlarr.",
      });
    }
  };

  const handleUnlink = async (indexerId: number) => {
    if (confirmingUnlinkId !== indexerId) {
      setConfirmingUnlinkId(indexerId);
      setTimeout(() => {
        setConfirmingUnlinkId(null);
      }, 4000);
      return;
    }

    setConfirmingUnlinkId(null);
    const indexer = indexers.find((i) => i.id === indexerId);
    const name = indexer?.name || `Indexer #${indexerId}`;
    const result = await unlinkIndexer(indexerId);
    if (result.success) {
      onToast({
        type: "success",
        title: "Indexer Unlinked",
        message: `Unlinked ${name} from ${trackerName}.`,
      });
    } else {
      onToast({
        type: "error",
        title: "Failed to Unlink Indexer",
        message: result.message || "Failed to unlink indexer.",
      });
    }
    return result;
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-3">
        <div className="h-4 w-40 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-100 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
        <span>Could not connect to Prowlarr or load indexers for this tracker.</span>
        <button
          type="button"
          onClick={onOpenLinkModal}
          className="text-xs font-semibold text-red-800 dark:text-red-300 underline hover:text-red-900 dark:hover:text-red-200 cursor-pointer"
        >
          Manage Links
        </button>
      </div>
    );
  }

  const anyActive = indexers.some((i) => i.enable);

  return (
    <div className="space-y-3">
      {/* Prowlarr Section Header & Actions */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            Prowlarr Indexers
          </span>
          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
            {indexers.length} {indexers.length === 1 ? "indexer" : "indexers"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {indexers.length > 0 && (
            <button
              type="button"
              onClick={handleToggleAll}
              disabled={runningActionId !== null}
              className="px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs transition-all cursor-pointer disabled:opacity-50"
            >
              {anyActive ? "Disable All" : "Enable All"}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLinkModal}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 border border-indigo-200 dark:border-indigo-800/60 rounded-lg shadow-2xs transition-all cursor-pointer"
          >
            <span className="text-sm leading-none font-bold">+</span>
            <span>Link Indexer</span>
          </button>
        </div>
      </div>

      {/* Indexer List or Empty State */}
      {indexers.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 text-center space-y-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No Prowlarr indexers are linked to <strong className="text-slate-700 dark:text-slate-200">{trackerName}</strong>.
          </p>
          <button
            type="button"
            onClick={onOpenLinkModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-2xs transition-colors cursor-pointer"
          >
            <span>+ Link Prowlarr Indexer</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {indexers.map((indexer) => {
            const isToggleRunning = runningActionId === `toggle-${indexer.id}`;
            const isProfileRunning = runningActionId === `profile-${indexer.id}`;
            const isUnlinkRunning = runningActionId === `unlink-${indexer.id}`;
            const isConfirmingUnlink = confirmingUnlinkId === indexer.id;
            const primaryUrl = indexer.indexerUrls?.[0] || null;

            return (
              <div
                key={indexer.id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 p-3.5 shadow-2xs space-y-3"
              >
                {/* Header: Title, Status Pill, Action Buttons */}
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <h4
                      className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate"
                      title={indexer.name}
                    >
                      {indexer.name}
                    </h4>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        indexer.enable
                          ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-600/20 dark:ring-emerald-500/30"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 ring-1 ring-slate-300 dark:ring-slate-700"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          indexer.enable ? "bg-emerald-500 animate-pulse" : "bg-slate-400 dark:bg-slate-500"
                        }`}
                      />
                      {indexer.enable ? "Active" : "Disabled"}
                    </span>
                  </div>

                  {/* Actions: Enable/Disable and Unlink */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isToggleRunning || runningActionId !== null}
                      onClick={() => handleToggleActive(indexer.id, indexer.enable)}
                      className={`px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50 ${
                        indexer.enable
                          ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-800/60 shadow-2xs"
                          : "text-white bg-blue-600 hover:bg-blue-700 border border-blue-600 shadow-2xs"
                      }`}
                    >
                      {isToggleRunning ? "Updating..." : indexer.enable ? "Disable" : "Enable"}
                    </button>

                    <button
                      type="button"
                      disabled={isUnlinkRunning || runningActionId !== null}
                      onClick={() => handleUnlink(indexer.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer disabled:opacity-50 ${
                        isConfirmingUnlink
                          ? "bg-red-600 text-white hover:bg-red-700 animate-pulse"
                          : "text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30"
                      }`}
                      title={isConfirmingUnlink ? "Click to confirm unlink" : "Unlink indexer from tracker"}
                    >
                      {isUnlinkRunning ? "Unlinking..." : isConfirmingUnlink ? "Confirm Unlink?" : "Unlink"}
                    </button>
                  </div>
                </div>

                {/* Footer Controls: Sync Profile selector & URL link */}
                <div className="flex items-center justify-between gap-4 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] font-medium shrink-0">
                      Sync Profile:
                    </span>
                    <CustomSelect
                      value={String(indexer.appProfileId)}
                      disabled={isProfileRunning || runningActionId !== null}
                      onChange={(v) => handleChangeProfile(indexer.id, parseInt(v, 10))}
                      options={syncProfiles.map((p) => ({ value: String(p.id), label: p.name }))}
                      size="xs"
                      aria-label="Sync profile"
                    />
                  </div>

                  {primaryUrl && (
                    <a
                      href={primaryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate max-w-[200px]"
                      title={primaryUrl}
                    >
                      <span className="truncate">{primaryUrl.replace(/^https?:\/\//, "")}</span>
                      <svg
                        className="w-2.5 h-2.5 shrink-0 opacity-70"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth="2"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
                        />
                      </svg>
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
