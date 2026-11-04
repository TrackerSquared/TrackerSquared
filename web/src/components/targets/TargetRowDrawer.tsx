import { Link } from "react-router-dom";
import type { TargetProgression, Tracker } from "../../types/tracker";
import type { FormattedRequirement } from "../../utils/benefitRegistry";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import type { ForecastType } from "../../utils/targetEvaluation";
import { MetricIcon, UnlockIcon, AccountAgeIcon } from "../tracker/ProgressionIcons";
import { trackerPath } from "../../utils/trackers";

export interface TargetRowDrawerProps {
  target: TargetProgression;
  tracker?: Tracker;
  criteriaItems: FormattedRequirement[];
  forecastType?: ForecastType;
  etaText?: string | null;
  dailyVelocityText?: string | null;
  targetUnlockDate?: Date | null;
  sampleDays?: number | null;
}

export function TargetRowDrawer({
  target,
  tracker,
  criteriaItems,
  forecastType,
  etaText,
  dailyVelocityText,
  targetUnlockDate,
  sampleDays,
}: TargetRowDrawerProps) {
  const groupProg = target.group_progression?.[0];
  const unlocks = groupProg?.unlocks || target.milestone_progression?.[0]?.unlocks || [];

  return (
    <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200/80 dark:border-slate-800 space-y-4">
      {/* Drawer Top Meta Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200/60 dark:border-slate-800/80">
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
          <span>
            Added on <strong className="text-slate-700 dark:text-slate-300 font-semibold">{new Date(target.created_at).toLocaleDateString()}</strong>
          </span>
          {target.is_completed && target.achieved_at && (
            <>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                Achieved on {new Date(target.achieved_at).toLocaleDateString()}
              </span>
            </>
          )}
          {tracker?.url && (
            <>
              <span className="text-slate-300 dark:text-slate-700">•</span>
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                className="text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>Visit Tracker Site</span>
                <svg className="w-3 h-3 opacity-75" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </a>
            </>
          )}
        </div>

        {/* Quick jump to Tracker Detail */}
        {tracker && (
        <Link
          to={trackerPath(tracker)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline"
        >
          <span>Open Full Tracker Progression</span>
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
          </svg>
        </Link>
        )}
      </div>

      {/* Detailed Criteria Breakdown Grid */}
      <div className="space-y-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
          Required Qualifications ({criteriaItems.length})
        </span>

        {criteriaItems.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500 italic p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800">
            No specific criteria requirements defined for this target.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {criteriaItems.map((item) => (
              <div
                key={item.key}
                className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3 shadow-2xs"
              >
                {/* Left: Icon & Label & Target info */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                      item.isMet
                        ? "bg-emerald-500 text-white shadow-2xs"
                        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    {item.isMet ? "✓" : <MetricIcon metricKey={item.key} className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate" title={item.detailedRequiredText}>
                      Target: <strong className="text-slate-600 dark:text-slate-300 font-semibold">{item.detailedRequiredText || item.requiredText}</strong>
                    </div>
                  </div>
                </div>

                {/* Right: Current progress & Deficit */}
                <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                  <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {item.detailedCurrentText || item.currentText}
                    {item.diffText && !item.isMet && (
                      <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold ml-1.5">
                        ({item.diffText})
                      </span>
                    )}
                  </div>
                  <div className="w-24 sm:w-32 bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.isMet ? "bg-emerald-500" : "bg-blue-600 dark:bg-blue-500"
                      }`}
                      style={{ width: `${item.progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unlocked Perks & Privileges Section */}
      {unlocks.length > 0 && (
        <div className="space-y-2 pt-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
            Perks & Privileges Unlocked
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {unlocks.map((u, i) => {
              const info = getUnlockInfo(u);
              return (
                <div
                  key={i}
                  className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800/80 flex items-start gap-2.5 shadow-2xs"
                >
                  <span className="p-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-500 dark:text-amber-400 shrink-0">
                    <UnlockIcon unlockType={u.type} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                      {info.title}
                    </div>
                    {info.description && (
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 line-clamp-2 mt-0.5 leading-tight">
                        {info.description}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Forecast Card: Differentiated between Waiting (Blue) and Estimating (Orange) */}
      {etaText && !target.is_completed && (
        forecastType === "waiting" ? (
          <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <AccountAgeIcon className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Waiting on Account Age: ~{etaText} remaining
                </div>
                <div className="text-[11px] text-blue-700/80 dark:text-blue-300/80">
                  {targetUnlockDate
                    ? `All other criteria satisfied. Will reach required account age on ${targetUnlockDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}.`
                    : "All other criteria satisfied. Waiting for account registration age requirement."}
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-blue-600 text-white shadow-2xs self-start sm:self-auto">
              Waiting: {etaText}
            </span>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              </span>
              <div>
                <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Estimated Velocity Forecast: ~{etaText} remaining
                </div>
                <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                  {dailyVelocityText
                    ? `Based on recent upload rate of ${dailyVelocityText} (calculated over ${sampleDays ? Math.round(sampleDays) : 30} days of tracker data).`
                    : "Based on recent rate of progression."}
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-amber-600 text-white shadow-2xs self-start sm:self-auto">
              Est: {etaText}
            </span>
          </div>
        )
      )}
    </div>
  );
}
