import type { FormattedRequirement } from "../../utils/benefitRegistry";
import type { AnyOfProgress } from "../../utils/targetEvaluation";
import { MetricIcon } from "../tracker/ProgressionIcons";

function CriteriaChip({ r }: { r: FormattedRequirement }) {
  return (
    <span
      title={chipTitle(r)}
      className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-medium border ${
        r.isMet
          ? "bg-success-soft text-success-strong border-success-line"
          : "bg-muted text-fg-muted border border-line-strong"
      }`}
    >
      <MetricIcon metricKey={r.key} icon={r.icon} className="w-3 h-3 shrink-0 opacity-75" />
      <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
      {r.isMet && <span className="text-success-fg font-bold ml-0.5">✓</span>}
    </span>
  );
}

function chipTitle(r: FormattedRequirement): string {
  return `${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})${r.diffText && !r.isMet ? ` · ${r.diffText}` : ""}`;
}

// An any_of as one chip, its alternatives split by a quiet "or", met when any one is.
function AnyOfChip({ anyOf }: { anyOf: AnyOfProgress }) {
  const title = [
    "Any one of:",
    ...anyOf.alternatives.map((alt) => `${alt.isMet ? "✓" : "•"} ${alt.items.map(chipTitle).join(" + ")}`),
  ].join("\n");
  return (
    <span
      title={title}
      className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-3xs font-medium border ${
        anyOf.isMet
          ? "bg-success-soft text-success-strong border-success-line"
          : "bg-muted text-fg-muted border border-line-strong"
      }`}
    >
      {anyOf.alternatives.map((alt, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span className="opacity-60 mx-0.5">or</span>}
          {alt.items.map((r, j) => (
            <span key={r.key} className="inline-flex items-center gap-1">
              {j > 0 && <span className="opacity-60">+</span>}
              <MetricIcon metricKey={r.key} icon={r.icon} className="w-3 h-3 shrink-0 opacity-75" />
              <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
            </span>
          ))}
        </span>
      ))}
      {anyOf.isMet && <span className="text-success-fg font-bold ml-0.5">✓</span>}
    </span>
  );
}

// A target's requirements as small chips, in the success colour with a tick when met. Hover
// for the requirement, the current value and what's left. An any_of is one more chip.
export function CriteriaChips({
  items,
  anyOf,
  className = "flex-wrap",
}: {
  items: FormattedRequirement[];
  anyOf?: AnyOfProgress | null;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-1.5 min-w-0 ${className}`}>
      {items.map((r) => (
        <CriteriaChip key={r.key} r={r} />
      ))}
      {anyOf && <AnyOfChip anyOf={anyOf} />}
    </div>
  );
}
