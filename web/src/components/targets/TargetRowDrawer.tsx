import { Link } from "react-router-dom";
import type { TargetProgression, Tracker, Unlock } from "../../types/tracker";
import type { FormattedRequirement } from "../../utils/benefitRegistry";
import { getUnlockInfo } from "../../utils/benefitRegistry";
import type { AnyOfProgress, ForecastType } from "../../utils/targetEvaluation";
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
  anyOf?: AnyOfProgress | null;
  forecastType?: ForecastType;
  etaText?: string | null;
  dailyVelocityText?: string | null;
  targetUnlockDate?: Date | null;
  sampleDays?: number | null;
  noForecastItems?: FormattedRequirement[];
}

function RequirementCard({ item }: { item: FormattedRequirement }) {
  return (
    <div className="h-full p-3 rounded-xl bg-surface border border-line flex items-center justify-between gap-3 shadow-2xs">
      {/* Left: Icon & Label & Target info */}
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
            item.isMet
              ? "bg-success text-on-solid shadow-2xs"
              : "bg-muted text-fg-muted border border-line-strong"
          }`}
        >
          {item.isMet ? "✓" : <MetricIcon metricKey={item.key} icon={item.icon} className="w-3.5 h-3.5" />}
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
  );
}

// A small word sat in the grid gap before a card: above it when the card
// starts a row, to its left when it follows another on the same row (md and
// up, two columns).
function GapBadge({ label, beside }: { label: string; beside: boolean }) {
  return (
    <span
      className={`absolute z-10 left-1/2 -top-[5px] -translate-x-1/2 -translate-y-1/2 px-1.5 rounded-full bg-well border border-line text-3xs font-bold text-fg-muted leading-4 ${
        beside ? "md:left-[-5px] md:top-1/2" : ""
      }`}
    >
      {label}
    </span>
  );
}

// An any_of: its alternatives flow through a two-column grid like the other
// requirements, an "or" in the gap between them. One-requirement
// alternatives sit side by side; one of several takes a full row of its own,
// its requirements joined by "+".
function AnyOfSection({ anyOf }: { anyOf: AnyOfProgress }) {
  const placed: { alt: AnyOfProgress["alternatives"][number]; i: number; wide: boolean; beside: boolean }[] = [];
  let col = 0;
  for (const [i, alt] of anyOf.alternatives.entries()) {
    const wide = alt.items.length > 1;
    const beside = !wide && col === 1;
    col = wide || beside ? 0 : 1;
    placed.push({ alt, i, wide, beside });
  }

  return (
    <div className="space-y-2 pt-1">
      <span className="text-3xs font-bold uppercase tracking-wider text-fg-subtle flex items-center gap-1.5">
        Any One Of
        {anyOf.isMet ? (
          <span className="text-success-fg">✓</span>
        ) : (
          <span className="normal-case tracking-normal font-semibold">· closest {anyOf.progressPct}%</span>
        )}
      </span>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {placed.map(({ alt, i, wide, beside }) => {
          const or = i > 0 && <GapBadge label="or" beside={beside} />;
          if (!wide) {
            const item = alt.items[0];
            return (
              <div key={i} className="relative">
                {or}
                {item && <RequirementCard item={item} />}
              </div>
            );
          }
          return (
            <div key={i} className="relative md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {or}
              {alt.items.map((item, j) => (
                <div key={item.key} className="relative">
                  {j > 0 && <GapBadge label="+" beside={j % 2 === 1} />}
                  <RequirementCard item={item} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TargetRowDrawer({
  target,
  tracker,
  unlocks,
  criteriaItems,
  anyOf,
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
          Required Qualifications ({criteriaItems.length + (anyOf ? 1 : 0)})
        </span>

        {criteriaItems.length === 0 && !anyOf ? (
          <p className="text-xs text-fg-subtle italic p-3 rounded-xl bg-surface border border-line">
            No specific criteria requirements defined for this target.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {criteriaItems.map((item) => (
              <RequirementCard key={item.key} item={item} />
            ))}
          </div>
        )}

        {anyOf && <AnyOfSection anyOf={anyOf} />}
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
            <MetricIcon metricKey={noForecastItems[0].key} icon={noForecastItems[0].icon} className="w-4 h-4" />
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
