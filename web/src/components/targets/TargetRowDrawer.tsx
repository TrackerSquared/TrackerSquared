import { Link } from "react-router-dom";
import type { TargetProgression, Tracker, Unlock } from "../../types/tracker";
import type { FormattedRequirement } from "../../utils/benefitRegistry";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import type { ForecastType } from "../../utils/targetEvaluation";
import { MetricIcon, UnlockIcon, AccountAgeIcon } from "../tracker/ProgressionIcons";
import { trackerPath } from "../../utils/trackers";
import { ClockIcon, ExternalLinkIcon } from "../ui/icons";

export interface TargetRowDrawerProps {
  target: TargetProgression;
  tracker?: Tracker;
  // What reaching the target unlocks, from the group or milestone it is
  // measured against.
  unlocks: Unlock[];
  criteriaItems: FormattedRequirement[];
  forecastType?: ForecastType;
  etaText?: string | null;
  dailyVelocityText?: string | null;
  targetUnlockDate?: Date | null;
  sampleDays?: number | null;
  noForecastItems?: FormattedRequirement[];
}

export function TargetRowDrawer({
  target,
  tracker,
  unlocks,
  criteriaItems,
  forecastType,
  etaText,
  dailyVelocityText,
  targetUnlockDate,
  sampleDays,
  noForecastItems = [],
}: TargetRowDrawerProps) {
  return (
    <div className="p-4 sm:p-5 bg-well border-t border-line space-y-4">
      {/* Drawer Top Meta Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-line">
        <div className="flex items-center gap-3 text-xs text-fg-muted flex-wrap">
          <span>
            Added on <strong className="text-fg-secondary font-semibold">{new Date(target.created_at).toLocaleDateString()}</strong>
          </span>
          {target.is_completed && target.achieved_at && (
            <>
              <span className="text-fg-faint">•</span>
              <span className="text-success-fg font-semibold">
                Achieved on {new Date(target.achieved_at).toLocaleDateString()}
              </span>
            </>
          )}
          {tracker?.url && (
            <>
              <span className="text-fg-faint">•</span>
              <a
                href={tracker.url}
                target="_blank"
                rel="noreferrer"
                className="text-accent-fg hover:underline inline-flex items-center gap-1"
              >
                <span>Visit site</span>
                <ExternalLinkIcon className="w-3 h-3 opacity-75" />
              </a>
            </>
          )}
        </div>

        {/* Quick jump to Tracker Detail */}
        {tracker && (
        <Link
          to={trackerPath(tracker)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-fg hover:text-accent-strong hover:underline"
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
        <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
          Required Qualifications ({criteriaItems.length})
        </span>

        {criteriaItems.length === 0 ? (
          <p className="text-xs text-fg-subtle italic p-3 rounded-xl bg-surface border border-line">
            No specific criteria requirements defined for this target.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {criteriaItems.map((item) => (
              <div
                key={item.key}
                className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between gap-3 shadow-2xs"
              >
                {/* Left: Icon & Label & Target info */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                      item.isMet
                        ? "bg-success text-on-solid shadow-2xs"
                        : "bg-muted text-fg-muted border border-line-strong"
                    }`}
                  >
                    {item.isMet ? "✓" : <MetricIcon metricKey={item.key} className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-fg truncate">
                      {item.label}
                    </div>
                    <div className="text-2xs text-fg-subtle truncate" title={item.detailedRequiredText}>
                      Target: <strong className="text-fg-secondary font-semibold">{item.detailedRequiredText || item.requiredText}</strong>
                    </div>
                  </div>
                </div>

                {/* Right: Current progress & Deficit */}
                <div className="flex flex-col items-end gap-1 shrink-0 ml-2">
                  <div className="text-xs font-bold text-fg-secondary">
                    {item.detailedCurrentText || item.currentText}
                    {item.diffText && !item.isMet && (
                      <span className="text-3xs text-warning-fg font-semibold ml-1.5">
                        ({item.diffText})
                      </span>
                    )}
                  </div>
                  <div className="w-24 sm:w-32 bg-muted h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.isMet ? "bg-success" : "bg-accent"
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
          <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle block">
            Perks & Privileges Unlocked
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {unlocks.map((u, i) => {
              const info = getUnlockInfo(u);
              return (
                <div
                  key={i}
                  className="p-2.5 rounded-xl bg-surface border border-line flex items-start gap-2.5 shadow-2xs"
                >
                  <span className="p-1 rounded-lg bg-warning-soft text-warning-fg shrink-0">
                    <UnlockIcon unlockType={u.type} className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-fg truncate">
                      {info.title}
                    </div>
                    {info.description && (
                      <div className="text-2xs text-fg-subtle line-clamp-2 mt-0.5 leading-tight">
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

      {noForecastItems.length > 0 && !target.is_completed && (
        <div className="p-3.5 rounded-xl bg-muted border border-line-strong flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-lg bg-raised text-fg-muted border border-line flex items-center justify-center shrink-0">
            <MetricIcon metricKey={noForecastItems[0].key} className="w-4 h-4" />
          </span>
          <div>
            <div className="text-xs font-bold text-fg-secondary">No forecast</div>
            <div className="text-2xs text-fg-muted">
              {noForecastItems.map((i) => i.label).join(", ")}{" "}
              {noForecastItems.length === 1 ? "is a custom metric" : "are custom metrics"}. Only the latest value is kept, so there's no rate to estimate from.
            </div>
          </div>
        </div>
      )}

      {/* Forecast Card: Differentiated between Waiting (Blue) and Estimating (Orange) */}
      {etaText && !target.is_completed && (
        forecastType === "waiting" ? (
          <div className="p-3.5 rounded-xl bg-accent-soft/70 border border-accent-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-accent text-on-solid flex items-center justify-center shrink-0 shadow-2xs">
                <AccountAgeIcon className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-accent-strong">
                  Waiting on Account Age: ~{etaText} remaining
                </div>
                <div className="text-2xs text-accent-strong/80">
                  {targetUnlockDate
                    ? `All other criteria satisfied. Will reach required account age on ${targetUnlockDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}.`
                    : "All other criteria satisfied. Waiting for account registration age requirement."}
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-accent text-on-solid shadow-2xs self-start sm:self-auto">
              Waiting: {etaText}
            </span>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-warning-soft/70 border border-warning-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-warning text-on-solid flex items-center justify-center shrink-0 shadow-2xs">
                <ClockIcon className="w-4 h-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-warning-strong">
                  Estimated Velocity Forecast: {etaText} remaining
                </div>
                <div className="text-2xs text-warning-strong/80">
                  {dailyVelocityText
                    ? `Based on recent upload rate of ${dailyVelocityText} (calculated over ${sampleDays ? Math.round(sampleDays) : 30} days of tracker data).`
                    : "Based on recent rate of progression."}
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-warning text-on-solid shadow-2xs self-start sm:self-auto">
              Est: {etaText}
            </span>
          </div>
        )
      )}
    </div>
  );
}
