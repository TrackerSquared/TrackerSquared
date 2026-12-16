import { Fragment } from "react";
import type { FormattedRequirement } from "../../utils/benefitRegistry";
import type { AnyOfAlternative, AnyOfProgress } from "../../utils/targetEvaluation";
import { MetricIcon } from "./ProgressionIcons";

function routeName(alt: AnyOfAlternative, index: number): string {
  return alt.items.length === 1 ? alt.items[0].label : `Route ${index + 1}`;
}

function RouteItem({ item, isClosest }: { item: FormattedRequirement; isClosest: boolean }) {
  const pct = item.isMet ? 100 : Math.min(100, Math.max(0, item.progressPct));
  return (
    <div className="flex items-center justify-between gap-3 px-2 py-1.5">
      <div className="flex items-center gap-2.5 min-w-0">
        {item.isMet ? (
          <span className="w-3.5 text-center text-xs font-bold text-success-fg shrink-0">✓</span>
        ) : (
          <MetricIcon metricKey={item.key} icon={item.icon} className="w-3.5 h-3.5 text-fg-muted shrink-0" />
        )}
        <span className={`text-xs sm:text-sm font-semibold truncate ${item.isMet ? "text-success-strong" : "text-fg"}`}>
          {item.label}
        </span>
        <span className="text-2xs text-fg-subtle shrink-0" title={item.detailedRequiredText}>
          {item.requiredText}
        </span>
        {isClosest && (
          <span className="text-3xs font-bold px-1.5 py-px rounded-full bg-accent-soft text-accent-fg shrink-0">
            Closest
          </span>
        )}
      </div>
      <div
        className="flex items-center gap-2.5 shrink-0"
        title={`${item.detailedCurrentText || item.currentText} of ${item.detailedRequiredText || item.requiredText}${!item.isMet && (item.detailedDiffText || item.diffText) ? ` (${item.detailedDiffText || item.diffText})` : ""}`}
      >
        <div className="w-20 sm:w-28 bg-track h-1.5 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${item.isMet ? "bg-success" : "bg-accent"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className={`text-2xs font-semibold min-w-12 text-right whitespace-nowrap ${item.isMet ? "text-success-fg" : "text-fg-secondary"}`}>
          {item.isMet ? "Met" : item.currentText}
        </span>
      </div>
    </div>
  );
}

// A rank's any_of as one requirement row: met when any route is met, with each
// route nested inside and split by OR. A route of several requirements groups
// them in one box joined by "+". The furthest route is marked Closest.
export function AnyOfRequirement({ anyOf, forceMet = false }: { anyOf: AnyOfProgress; forceMet?: boolean }) {
  const isMet = forceMet || anyOf.isMet;
  const best = anyOf.alternatives[anyOf.bestIndex];
  const pct = isMet ? 100 : anyOf.progressPct;
  const count = anyOf.alternatives.length;

  return (
    <div className={`rounded-xl border ${isMet ? "bg-success-soft/30 border-success-line" : "bg-well border-line"}`}>
      <div className="px-4 py-2.5 flex items-center justify-between text-xs">
        <div className="flex items-center gap-3 min-w-0">
          {isMet ? (
            <span className="w-6 h-6 rounded-lg flex items-center justify-center text-3xs font-bold shrink-0 bg-success text-on-solid shadow-2xs">
              ✓
            </span>
          ) : (
            <span className="tone-logic-or w-6 h-6 rounded-lg flex items-center justify-center shrink-0 bg-tone-soft text-tone-fg ring-1 ring-tone-line">
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9" />
              </svg>
            </span>
          )}
          <div className="min-w-0">
            <div className="font-bold text-fg text-xs sm:text-sm truncate">Any one of</div>
            <div className="text-2xs text-fg-subtle">
              {count} {count === 1 ? "route" : "routes"} · meet one to satisfy this
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0 ml-4">
          <div className="w-28 sm:w-40 md:w-48 bg-track h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${isMet ? "bg-success" : "bg-accent"}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="text-2xs text-fg-subtle font-medium">
            {anyOf.isMet ? (
              <>
                Met by: <strong className="font-semibold text-success-fg">{routeName(best, anyOf.bestIndex)}</strong>
              </>
            ) : isMet ? (
              "Unlocked"
            ) : (
              <>
                Closest: <strong className="font-semibold text-fg-secondary">{routeName(best, anyOf.bestIndex)}, {anyOf.progressPct}%</strong>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="px-3 pb-3 space-y-1.5">
        {anyOf.alternatives.map((alt, i) => {
          const isClosest = i === anyOf.bestIndex && !anyOf.isMet;
          return (
            <Fragment key={i}>
              {i > 0 && (
                <div className="flex items-center gap-2 text-3xs font-bold tracking-wider text-fg-subtle">
                  <span className="h-px flex-1 bg-line" />
                  OR
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <div
                className={`rounded-lg bg-surface border ${alt.items.length > 1 ? "p-1" : "px-1"} ${
                  alt.isMet ? "border-success-line" : isClosest ? "border-accent-line" : "border-line"
                }`}
              >
                {alt.items.map((item, j) => (
                  <Fragment key={item.key}>
                    {j > 0 && (
                      <div className="flex items-center gap-2 px-2 text-3xs font-bold text-fg-subtle">
                        <span className="w-3.5 text-center">+</span>
                        <span className="h-px flex-1 bg-line-subtle" />
                      </div>
                    )}
                    <RouteItem item={item} isClosest={isClosest && j === 0} />
                  </Fragment>
                ))}
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
