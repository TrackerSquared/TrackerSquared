import type { StandardMetricKey } from "../../types/tracker";
import { FilterPopover } from "../common/FilterPopover";
import { METRIC_REGISTRY } from "../../utils/metricRegistry";
import { STANDARD_METRIC_KEYS } from "../../utils/metricKeys";

type Presence = "any" | "has" | "missing";

const PRESENCE_OPTIONS: { value: Presence; label: string; activeClass: string }[] = [
  {
    value: "any",
    label: "Any",
    activeClass: "bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs",
  },
  {
    value: "has",
    label: "Has",
    activeClass: "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 shadow-2xs",
  },
  {
    value: "missing",
    label: "Missing",
    activeClass: "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 shadow-2xs",
  },
];

interface FieldPresenceFilterProps {
  id?: string;
  contains: StandardMetricKey[];
  missing: StandardMetricKey[];
  onChange: (contains: StandardMetricKey[], missing: StandardMetricKey[]) => void;
}

function summary(contains: StandardMetricKey[], missing: StandardMetricKey[]): string {
  if (contains.length + missing.length === 1) {
    const field = contains[0] ?? missing[0];
    return `${contains.length ? "Has" : "Missing"} ${METRIC_REGISTRY[field].label}`;
  }
  const parts = [];
  if (contains.length) parts.push(`${contains.length} present`);
  if (missing.length) parts.push(`${missing.length} missing`);
  return parts.join(", ") || "Any";
}

// Narrows datapoints to those where chosen fields have a value, or are empty.
// Each field is Any, Has or Missing, so one field can't be in both lists.
export function FieldPresenceFilter({ id, contains, missing, onChange }: FieldPresenceFilterProps) {
  const activeCount = contains.length + missing.length;

  const presenceOf = (field: StandardMetricKey): Presence =>
    contains.includes(field) ? "has" : missing.includes(field) ? "missing" : "any";

  // Keeps both lists in display order, whatever order fields were picked in.
  const setPresence = (field: StandardMetricKey, presence: Presence) => {
    const pick = (list: StandardMetricKey[], include: boolean) =>
      STANDARD_METRIC_KEYS.filter((f) => (f === field ? include : list.includes(f)));
    onChange(pick(contains, presence === "has"), pick(missing, presence === "missing"));
  };

  return (
    <FilterPopover
      id={id}
      summary={summary(contains, missing)}
      active={activeCount > 0}
      heading="Filter by field"
      onReset={() => onChange([], [])}
    >
      {STANDARD_METRIC_KEYS.map((field) => {
        const label = METRIC_REGISTRY[field].label;
        const current = presenceOf(field);
        return (
          <div key={field} className="px-3 py-1 flex items-center justify-between gap-3">
            <span
              className={`text-xs truncate ${
                current === "any" ? "text-slate-700 dark:text-slate-300" : "font-semibold text-slate-900 dark:text-slate-100"
              }`}
            >
              {label}
            </span>
            <div
              role="radiogroup"
              aria-label={label}
              className="flex shrink-0 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800"
            >
              {PRESENCE_OPTIONS.map((opt) => {
                const isActive = current === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    onClick={() => setPresence(field, opt.value)}
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                      isActive
                        ? opt.activeClass
                        : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </FilterPopover>
  );
}
