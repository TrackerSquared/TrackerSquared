import { useMemo } from "react";
import type { Milestone, Target } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { formatRequirementsList } from "../../utils/benefitRegistry";
import { MetricIcon } from "./ProgressionIcons";
import { UnlockPill } from "./UnlockPill";

interface MilestoneRibbonProps {
  milestones?: Milestone[];
  currentStats: {
    upload?: number | null;
    download?: number | null;
    seedsize?: number | null;
    ratio?: number | null;
    accountAgeSeconds?: number | null;
    avgSeedtimeSeconds?: number | null;
    uploads?: number | null;
    bonusPoints?: number | null;
    customMetrics?: Record<string, unknown>;
  };
  targets?: Target[];
  onSetTarget?: (targetRef: string) => void;
  onRemoveTarget?: (targetId: number) => void;
  className?: string;
  // The tracker's definition name, so perks can link to its Pathways page.
  definitionName?: string;
}

export function MilestoneRibbon({
  milestones,
  currentStats,
  targets,
  onSetTarget,
  onRemoveTarget,
  definitionName,
  className = "pt-4 border-t border-slate-200/60 dark:border-slate-800",
}: MilestoneRibbonProps) {
  const { settings } = useSettings();

  const evaluatedMilestones = useMemo(() => {
    if (!milestones || milestones.length === 0) return [];

    return milestones.map((m) => {
      const items = formatRequirementsList(m.requirements, undefined, currentStats, settings.unitSystem);
      const isCompleted = items.length > 0 && items.every((i) => i.isMet);
      const avgProgress =
        items.length > 0
          ? Math.round(items.reduce((acc, curr) => acc + curr.progressPct, 0) / items.length)
          : isCompleted
          ? 100
          : 0;

      const pinnedTarget = targets?.find(
        (t) => t.target_type === "milestone" && t.target_ref === m.name
      );

      return {
        milestone: m,
        requirements: items,
        isCompleted,
        avgProgress,
        pinnedTarget,
      };
    });
  }, [milestones, currentStats, targets, settings.unitSystem]);

  if (evaluatedMilestones.length === 0) {
    return null;
  }

  return (
    <div className={`${className} space-y-2.5`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold text-xs border border-purple-200/60 dark:border-purple-900/40 shadow-2xs">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.004 0H8.496m5.004 0V9.75a3.75 3.75 0 0 0-7.5 0v4.5m10.5-2.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
            </svg>
          </div>
          <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
            Lifetime Milestones & Unlocks
          </h4>
        </div>
        <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">
          {evaluatedMilestones.filter((m) => m.isCompleted).length} of {evaluatedMilestones.length} satisfied
        </span>
      </div>

      {/* Milestone Rows Stack */}
      <div className="space-y-2">
        {evaluatedMilestones.map(({ milestone, requirements, isCompleted, avgProgress, pinnedTarget }) => {
          return (
            <div
              key={milestone.name}
              className={`px-3.5 py-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4 transition-all ${
                isCompleted
                  ? "bg-emerald-50/30 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/40 shadow-2xs"
                  : "bg-white dark:bg-slate-900 border-slate-200/70 dark:border-slate-800 shadow-2xs"
              }`}
            >
              {/* Left: Indicator Icon + Milestone Name */}
              <div className="flex items-center gap-2.5 min-w-0 sm:w-48 lg:w-56 shrink-0">
                <span
                  className={`w-6 h-6 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                    isCompleted
                      ? "bg-emerald-500 text-white shadow-2xs"
                      : "bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border border-purple-200/60 dark:border-purple-900/40"
                  }`}
                >
                  {isCompleted ? (
                    "✓"
                  ) : (
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.2" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 18.75h-9m9 0a3 3 0 0 1 3 3h-15a3 3 0 0 1 3-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.004 0H8.496m5.004 0V9.75a3.75 3.75 0 0 0-7.5 0v4.5m10.5-2.25a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
                    </svg>
                  )}
                </span>
                <div className="min-w-0">
                  <h5 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                    {milestone.name}
                  </h5>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium block truncate">
                    {isCompleted
                      ? "Milestone completed"
                      : `${requirements.filter((r) => r.isMet).length} of ${requirements.length} met (${avgProgress}%)`}
                  </span>
                </div>
              </div>

              {/* Center: Requirements Chips + Unlocks (Tree view chip style) */}
              <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                {requirements.map((r) => (
                  <span
                    key={r.key}
                    title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})`}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                      r.isMet
                        ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/40"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/40"
                    }`}
                  >
                    <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
                    <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
                  </span>
                ))}

                {/* Unlock Perks */}
                {milestone.unlocks && milestone.unlocks.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="h-3 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
                    {milestone.unlocks.map((u, i) => (
                      <UnlockPill key={i} unlock={u} definitionName={definitionName} />
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Progress Bar + Action/Status */}
              <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
                {/* Progress Bar (if in progress) */}
                {!isCompleted && (
                  <div
                    className="hidden sm:flex flex-col items-end gap-1 shrink-0"
                    title={`${avgProgress}% completed (${requirements.filter((r) => r.isMet).length} of ${requirements.length} satisfied)`}
                  >
                    <div className="w-20 md:w-28 bg-slate-200 dark:bg-slate-700/80 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-purple-500 rounded-full transition-all duration-300"
                        style={{ width: `${avgProgress}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                      {avgProgress}%
                    </span>
                  </div>
                )}

                {/* Status Badge or Target Button */}
                {isCompleted ? (
                  <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300 shrink-0">
                    ✓ Met
                  </span>
                ) : pinnedTarget ? (
                  <button
                    type="button"
                    onClick={() => onRemoveTarget?.(pinnedTarget.id)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 transition-colors cursor-pointer shrink-0"
                    title="Pinned target (click to unpin)"
                    aria-label="Pinned target (click to unpin)"
                  >
                    <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                    </svg>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSetTarget?.(milestone.name)}
                    className="w-7 h-7 rounded-lg flex items-center justify-center bg-slate-100 hover:bg-blue-50 dark:bg-slate-800 dark:hover:bg-blue-950/50 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer shrink-0"
                    title="Set as target goal"
                    aria-label="Set as target goal"
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="12" y1="17" x2="12" y2="22" />
                      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a1 1 0 0 0 1-1V3a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
