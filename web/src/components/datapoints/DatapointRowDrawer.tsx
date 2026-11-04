import { useState, useMemo, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { Tracker, TrackerDataPoint } from "../../types/tracker";
import type { UpdateDataPointInput } from "../../types/datapoints";
import {
  bytesToString,
  formatDate,
  formatDuration,
} from "../../utils/format";
import { useSettings } from "../../context/SettingsContext";
import { SOURCE_BADGE_CLASSES, SOURCE_LABELS } from "../../utils/sources";
import { trackerPath } from "../../utils/trackers";

interface DatapointRowDrawerProps {
  datapoint: TrackerDataPoint;
  tracker?: Tracker;
  onSave: (updated: UpdateDataPointInput) => Promise<void>;
  onDelete: () => void;
  onCollapse: () => void;
}

export function DatapointRowDrawer({
  datapoint,
  tracker,
  onSave,
  onDelete,
  onCollapse,
}: DatapointRowDrawerProps) {
  const { settings } = useSettings();

  // Form State
  const [upload, setUpload] = useState<number | null>(datapoint.upload ?? null);
  const [download, setDownload] = useState<number | null>(datapoint.download ?? null);

  // Nullable metrics
  const [bonusPoints, setBonusPoints] = useState<number | null>(
    datapoint.bonus_points ?? null
  );
  const [seeding, setSeeding] = useState<number | null>(
    datapoint.seeding ?? null
  );
  const [seedsize, setSeedsize] = useState<number | null>(
    datapoint.seedsize ?? null
  );
  const [uploads, setUploads] = useState<number | null>(
    datapoint.uploads ?? null
  );
  const [snatched, setSnatched] = useState<number | null>(
    datapoint.snatched ?? null
  );
  const [tokens, setTokens] = useState<number | null>(
    datapoint.tokens ?? null
  );
  const [requiredRatio, setRequiredRatio] = useState<number | null>(
    datapoint.required_ratio ?? null
  );
  const [avgSeedtime, setAvgSeedtime] = useState<number | null>(
    datapoint.average_seedtime ?? null
  );

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Has changes detection
  const isDirty = useMemo(() => {
    return (
      upload !== (datapoint.upload ?? null) ||
      download !== (datapoint.download ?? null) ||
      bonusPoints !== (datapoint.bonus_points ?? null) ||
      seeding !== (datapoint.seeding ?? null) ||
      seedsize !== (datapoint.seedsize ?? null) ||
      uploads !== (datapoint.uploads ?? null) ||
      snatched !== (datapoint.snatched ?? null) ||
      tokens !== (datapoint.tokens ?? null) ||
      requiredRatio !== (datapoint.required_ratio ?? null) ||
      avgSeedtime !== (datapoint.average_seedtime ?? null)
    );
  }, [
    upload,
    download,
    bonusPoints,
    seeding,
    seedsize,
    uploads,
    snatched,
    tokens,
    requiredRatio,
    avgSeedtime,
    datapoint,
  ]);

  const handleReset = () => {
    setUpload(datapoint.upload ?? null);
    setDownload(datapoint.download ?? null);
    setBonusPoints(datapoint.bonus_points ?? null);
    setSeeding(datapoint.seeding ?? null);
    setSeedsize(datapoint.seedsize ?? null);
    setUploads(datapoint.uploads ?? null);
    setSnatched(datapoint.snatched ?? null);
    setTokens(datapoint.tokens ?? null);
    setRequiredRatio(datapoint.required_ratio ?? null);
    setAvgSeedtime(datapoint.average_seedtime ?? null);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isDirty || isSaving) return;

    setIsSaving(true);
    setErrorMsg(null);

    try {
      const payload: UpdateDataPointInput = {
        upload,
        download,
        bonus_points: bonusPoints,
        seeding,
        seedsize,
        uploads,
        snatched,
        tokens,
        required_ratio: requiredRatio,
        average_seedtime: avgSeedtime,
      };
      await onSave(payload);
    } catch (err: unknown) {
      console.error("Failed to save datapoint", err);
      const msg =
        err instanceof Error ? err.message : "Failed to update datapoint";
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full max-w-full min-w-0 p-4 sm:p-6 bg-gradient-to-b from-slate-50 to-slate-100/70 dark:from-slate-900 dark:to-slate-950/70 border-t border-b border-slate-200/90 dark:border-slate-800 space-y-5">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 min-w-0">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shadow-xs shrink-0" />
          <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 tracking-tight truncate">
            Datapoint Details:{" "}
            <span className="text-blue-600 dark:text-blue-400">
              {tracker?.name || `Tracker #${datapoint.tracker_id}`}
            </span>
          </h3>
          <span className="text-slate-400 dark:text-slate-500 text-xs shrink-0">•</span>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap shrink-0">
            {formatDate(datapoint.timestamp, true)}
          </span>
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider border shrink-0 ${SOURCE_BADGE_CLASSES[datapoint.source]}`}
          >
            {SOURCE_LABELS[datapoint.source]}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {tracker && (
            <Link
              to={trackerPath(tracker)}
              className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1"
            >
              <span>View Tracker</span>
              <span>↗</span>
            </Link>
          )}
          <button
            type="button"
            onClick={onCollapse}
            className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            ✕ Collapse
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium flex items-center justify-between">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Editing Form */}
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Section 1: Data Transfer */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              Data Transfer
            </h4>
            <div className="h-px bg-slate-200 dark:border-slate-800 flex-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Upload (bytes)
                </label>
                <div className="flex items-center gap-2">
                  {upload != null && (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">
                      ≈ {bytesToString(upload, settings.unitSystem)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setUpload(upload === null ? 0 : null)}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {upload === null ? "+ Enable" : "Clear"}
                  </button>
                </div>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                disabled={upload === null}
                value={upload ?? ""}
                placeholder="Not recorded"
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setUpload(val === "" ? null : Math.max(0, parseInt(val, 10) || 0));
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Download (bytes)
                </label>
                <div className="flex items-center gap-2">
                  {download != null && (
                    <span className="text-[11px] text-slate-400 dark:text-slate-500 font-normal">
                      ≈ {bytesToString(download, settings.unitSystem)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setDownload(download === null ? 0 : null)}
                    className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {download === null ? "+ Enable" : "Clear"}
                  </button>
                </div>
              </div>
              <input
                type="number"
                min="0"
                step="1"
                disabled={download === null}
                value={download ?? ""}
                placeholder="Not recorded"
                onChange={(e) => {
                  const val = e.target.value.trim();
                  setDownload(val === "" ? null : Math.max(0, parseInt(val, 10) || 0));
                }}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Torrents & Activity */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              Torrents & Seeding Activity
            </h4>
            <div className="h-px bg-slate-200 dark:border-slate-800 flex-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            {/* Seeding */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Seeding Count
                </label>
                <button
                  type="button"
                  onClick={() => setSeeding(seeding === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {seeding === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={seeding === null}
                value={seeding ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setSeeding(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            {/* Seed Size */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Seed Size
                </label>
                <button
                  type="button"
                  onClick={() => setSeedsize(seedsize === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {seedsize === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={seedsize === null}
                value={seedsize ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setSeedsize(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {seedsize !== null && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate">
                  ≈ {bytesToString(seedsize, settings.unitSystem)}
                </span>
              )}
            </div>

            {/* Uploads */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Uploads
                </label>
                <button
                  type="button"
                  onClick={() => setUploads(uploads === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {uploads === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={uploads === null}
                value={uploads ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setUploads(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            {/* Snatched */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Snatched
                </label>
                <button
                  type="button"
                  onClick={() => setSnatched(snatched === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {snatched === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={snatched === null}
                value={snatched ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setSnatched(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            {/* Average Seedtime */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Avg Seedtime (sec)
                </label>
                <button
                  type="button"
                  onClick={() => setAvgSeedtime(avgSeedtime === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {avgSeedtime === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={avgSeedtime === null}
                value={avgSeedtime ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setAvgSeedtime(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
              {avgSeedtime !== null && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500 block truncate">
                  ≈ {formatDuration(avgSeedtime)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Section 3: Points, Tokens & Requirements */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
              Economy & Standing
            </h4>
            <div className="h-px bg-slate-200 dark:border-slate-800 flex-1" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Bonus Points */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Bonus Points
                </label>
                <button
                  type="button"
                  onClick={() => setBonusPoints(bonusPoints === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {bonusPoints === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                step="any"
                disabled={bonusPoints === null}
                value={bonusPoints ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setBonusPoints(e.target.value === "" ? null : parseFloat(e.target.value) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            {/* Tokens */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tokens
                </label>
                <button
                  type="button"
                  onClick={() => setTokens(tokens === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {tokens === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                min="0"
                disabled={tokens === null}
                value={tokens ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setTokens(e.target.value === "" ? null : parseInt(e.target.value, 10) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>

            {/* Required Ratio */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Required Ratio
                </label>
                <button
                  type="button"
                  onClick={() => setRequiredRatio(requiredRatio === null ? 0 : null)}
                  className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {requiredRatio === null ? "+ Enable" : "Clear"}
                </button>
              </div>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={requiredRatio === null}
                value={requiredRatio ?? ""}
                placeholder="Not recorded"
                onChange={(e) =>
                  setRequiredRatio(e.target.value === "" ? null : parseFloat(e.target.value) || 0)
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-900 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onDelete}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-white bg-red-50 dark:bg-red-950/40 hover:bg-red-600 dark:hover:bg-red-600 border border-red-200 dark:border-red-900/50 hover:border-red-600 rounded-xl transition-all shadow-2xs cursor-pointer"
          >
            <span>🗑️</span>
            <span>Delete Datapoint</span>
          </button>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button
              type="button"
              onClick={handleReset}
              disabled={!isDirty || isSaving}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-all shadow-2xs disabled:opacity-40 cursor-pointer"
            >
              Reset
            </button>

            <button
              type="submit"
              disabled={!isDirty || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl transition-all shadow-xs disabled:opacity-40 cursor-pointer"
            >
              {isSaving && (
                <svg
                  className="w-3.5 h-3.5 animate-spin"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    className="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8v8H4z"
                  />
                </svg>
              )}
              <span>{isSaving ? "Saving..." : "Save Changes"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
