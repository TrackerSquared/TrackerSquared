import type { FormattedRequirement } from "../../utils/benefitRegistry";
import { MetricIcon } from "../tracker/ProgressionIcons";

// A target's requirements as small chips, in the success colour with a tick when met. Hover
// for the requirement, the current value and what's left.
export function CriteriaChips({ items, className = "flex-wrap" }: { items: FormattedRequirement[]; className?: string }) {
  return (
    <div className={`flex items-center gap-1.5 min-w-0 ${className}`}>
      {items.map((r) => (
        <span
          key={r.key}
          title={`${r.label}: ${r.detailedRequiredText || r.requiredText} (Current: ${r.detailedCurrentText || r.currentText})${r.diffText && !r.isMet ? ` · ${r.diffText}` : ""}`}
          className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border ${
            r.isMet
              ? "bg-success-soft text-success-strong border-success-line"
              : "bg-muted text-fg-muted border border-line-strong"
          }`}
        >
          <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
          <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
          {r.isMet && <span className="text-success-fg font-bold ml-0.5">✓</span>}
        </span>
      ))}
    </div>
  );
}
