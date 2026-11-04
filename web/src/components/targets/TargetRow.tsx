import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import type { TargetProgression, Tracker, TrackerStats } from "../../types/tracker";
import type { UnitSystemOption } from "../../types/settings";
import {
  computeTargetProgress,
  formatTargetTitle,
} from "../../utils/targetEvaluation";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import {
  MetricIcon,
  PerkUnlockIcon,
  MilestoneSignpostIcon,
  UserGroupBadgeIcon,
} from "../tracker/ProgressionIcons";
import { TargetRowDrawer } from "./TargetRowDrawer";
import { UnlockPill } from "../tracker/UnlockPill";
import { trackerPath } from "../../utils/trackers";

export interface TargetRowProps {
  target: TargetProgression;
  tracker?: Tracker;
  trackerStats?: TrackerStats | null;
  unitSystem?: UnitSystemOption;
  onDelete: (targetId: number, trackerId: number) => void;
  isDeleting?: boolean;
}

export function TargetRow({
  target,
  tracker,
  trackerStats,
  unitSystem = "binary",
  onDelete,
  isDeleting = false,
}: TargetRowProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Computed progression & ETA
  const {
    criteriaItems,
    metCount,
    isAllMet,
    progressPct: overallProgressPct,
    forecastType,
    etaText,
    dailyVelocityText,
    targetUnlockDate,
    sampleDays,
  } = useMemo(() => {
    return computeTargetProgress(target, tracker, trackerStats, unitSystem);
  }, [target, tracker, trackerStats, unitSystem]);

  const groupProg = target.group_progression?.[0];
  const milestoneProg = target.milestone_progression?.[0];
  const unlocks = groupProg?.unlocks || milestoneProg?.unlocks || [];

  const targetTitle = useMemo(() => {
    return formatTargetTitle(target, tracker);
  }, [target, tracker]);

  const trackerName = tracker?.name || `Tracker #${target.tracker_id}`;

  return (
    <div
      className={`rounded-2xl border transition-all duration-200 overflow-hidden shadow-2xs ${
        target.is_completed
          ? "bg-white dark:bg-slate-900 border-emerald-200/80 dark:border-emerald-800/60 ring-1 ring-emerald-500/10"
          : isDrawerOpen
          ? "bg-white dark:bg-slate-900 border-blue-500/40 dark:border-blue-500/40 ring-1 ring-blue-500/20"
          : "bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700"
      }`}
    >
      {/* Primary Horizontal Row */}
      <div
        onClick={() => setIsDrawerOpen((prev) => !prev)}
        className="px-4 py-3.5 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 transition-colors cursor-pointer select-none hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsDrawerOpen((prev) => !prev);
          }
        }}
        aria-expanded={isDrawerOpen}
        title={isDrawerOpen ? "Click to collapse details drawer" : "Click to open details drawer"}
      >
        {/* Left: Avatar + Specific Goal Icon + Title & Badges */}
        <div className="flex items-center gap-3 min-w-0 sm:w-72 lg:w-80 shrink-0">
          <TrackerAvatar
            slug={tracker?.slug} label={tracker?.definition?.abbr}
            name={tracker?.name}
            size="sm"
            className="shrink-0 ring-1 ring-slate-200/80 dark:ring-slate-700/60"
          />

          {/* Goal Type Icon Indicator */}
          <span
            className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
              target.is_completed
                ? "bg-emerald-500 text-white shadow-2xs"
                : target.target_type === "unlock"
                ? "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200/60 dark:border-amber-900/40"
                : target.target_type === "milestone"
                ? "bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border border-purple-200/60 dark:border-purple-900/40"
                : "bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-900/40"
            }`}
          >
            {target.is_completed ? (
              "✓"
            ) : target.target_type === "unlock" ? (
              <PerkUnlockIcon className="w-3.5 h-3.5" />
            ) : target.target_type === "milestone" ? (
              <MilestoneSignpostIcon className="w-3.5 h-3.5" />
            ) : (
              <UserGroupBadgeIcon className="w-3.5 h-3.5" />
            )}
          </span>

          <div className="min-w-0">
            <h4 className="text-sm font-black text-slate-900 dark:text-slate-100 tracking-tight truncate">
              {targetTitle}
            </h4>
            <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
              {tracker ? (
                <Link
                  to={trackerPath(tracker)}
                  onClick={(e) => e.stopPropagation()}
                  className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate"
                >
                  {trackerName}
                </Link>
              ) : (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">{trackerName}</span>
              )}

              {/* Badges: User Group Tier or Milestone (No Perk Unlock bubble) */}
              {target.target_type === "user_group" && (
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 ring-1 ring-blue-500/20">
                  {groupProg?.tier != null ? `Tier ${groupProg.tier}` : "User Group"}
                </span>
              )}

              {target.target_type === "milestone" && (
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 ring-1 ring-purple-500/20">
                  Milestone
                </span>
              )}

              {groupProg?.track && (
                <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {groupProg.track}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Center: Requirements Chips + Unlocks */}
        <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
          {criteriaItems.map((r) => (
            <span
              key={r.key}
              title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})${r.diffText && !r.isMet ? ` · ${r.diffText}` : ""}`}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                r.isMet
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/40"
                  : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/40"
              }`}
            >
              <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
              <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
              {r.isMet && <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-0.5">✓</span>}
            </span>
          ))}

          {/* Unlock Perks Pills */}
          {unlocks.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
              <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
              {unlocks.map((u, i) => (
                <UnlockPill key={i} unlock={u} definitionName={tracker?.definition?.name} />
              ))}
            </div>
          )}
        </div>

        {/* Right: Progress Bar / ETA / Action Buttons */}
        <div className="flex items-center gap-3 shrink-0 self-end lg:self-center">
          {/* Velocity / Waiting ETA Pill */}
          {etaText && !target.is_completed && (
            forecastType === "waiting" ? (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500/20"
                title={`Waiting on account age: ${etaText}`}
              >
                <svg className="w-3 h-3 opacity-80" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clipRule="evenodd" />
                </svg>
                <span>Waiting: {etaText}</span>
              </span>
            ) : (
              <span
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/20"
                title={`Estimated time remaining based on recent upload velocity: ${etaText}`}
              >
                <svg className="w-3 h-3 opacity-80" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clipRule="evenodd" />
                </svg>
                <span>Est: {etaText}</span>
              </span>
            )
          )}

          {/* Progress Bar & Percentage */}
          {target.is_completed ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/20">
              <svg className="w-3 h-3 text-emerald-600 dark:text-emerald-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clipRule="evenodd" />
              </svg>
              Achieved
            </span>
          ) : (
            <div
              className="flex flex-col items-end gap-1 shrink-0"
              title={`${overallProgressPct}% complete (${metCount} of ${criteriaItems.length} criteria satisfied)`}
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>{overallProgressPct}%</span>
                <span className="text-[10px] text-slate-400 font-normal">
                  ({metCount}/{criteriaItems.length})
                </span>
              </div>
              <div className="w-24 sm:w-32 bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isAllMet ? "bg-emerald-500" : "bg-blue-600 dark:bg-blue-500"
                  }`}
                  style={{ width: `${overallProgressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Action: Delete / Unpin */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(target.id, target.tracker_id);
            }}
            disabled={isDeleting}
            className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            title="Remove target"
            aria-label="Remove target"
          >
            {isDeleting ? (
              <svg className="w-4 h-4 animate-spin text-slate-500" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="1.8" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
              </svg>
            )}
          </button>

          {/* Drawer Toggle Chevron */}
          <div
            className={`p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-transform duration-200 ${
              isDrawerOpen ? "rotate-180 text-blue-600 dark:text-blue-400" : ""
            }`}
            aria-hidden="true"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
            </svg>
          </div>
        </div>
      </div>

      {/* Expandable Drawer Below Row with Smooth Transition */}
      <div
        className={`grid transition-[grid-template-rows] duration-250 ease-in-out ${
          isDrawerOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
        }`}
      >
        <div className="overflow-hidden">
          <TargetRowDrawer
            target={target}
            tracker={tracker}
            criteriaItems={criteriaItems}
            forecastType={forecastType}
            etaText={etaText}
            dailyVelocityText={dailyVelocityText}
            targetUnlockDate={targetUnlockDate}
            sampleDays={sampleDays}
          />
        </div>
      </div>
    </div>
  );
}
