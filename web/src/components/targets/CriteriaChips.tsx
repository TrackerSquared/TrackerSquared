import type { FormattedRequirement } from "../../utils/benefitRegistry";
import { MetricIcon } from "../tracker/ProgressionIcons";

// A target's requirements as small chips, green with a tick when met. Hover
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
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/50 dark:border-emerald-800/40"
              : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/40"
          }`}
        >
          <MetricIcon metricKey={r.key} className="w-3 h-3 shrink-0 opacity-75" />
          <span>{r.valueText || r.requiredText.replace(/^(Ratio\s*)/i, "")}</span>
          {r.isMet && <span className="text-emerald-600 dark:text-emerald-400 font-bold ml-0.5">✓</span>}
        </span>
      ))}
    </div>
  );
}
