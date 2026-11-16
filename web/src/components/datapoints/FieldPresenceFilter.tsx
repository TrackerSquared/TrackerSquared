import type { StandardMetricKey } from "../../types/tracker";
import { FilterPopover } from "../common/FilterPopover";
import { METRIC_REGISTRY } from "../../utils/metricRegistry";
import { STANDARD_METRIC_KEYS } from "../../utils/metricKeys";

type Presence = "any" | "has" | "missing";

const PRESENCE_OPTIONS: { value: Presence; label: string; activeClass: string }[] = [
  {
    value: "any",
    label: "Any",
    activeClass: "bg-raised text-fg shadow-2xs",
  },
  {
    value: "has",
    label: "Has",
    activeClass: "bg-success-soft text-success-strong shadow-2xs",
  },
  {
    value: "missing",
    label: "Missing",
    activeClass: "bg-danger-soft text-danger-strong shadow-2xs",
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
                current === "any" ? "text-fg-secondary" : "font-semibold text-fg"
              }`}
            >
              {label}
            </span>
            <div
              role="radiogroup"
              aria-label={label}
              className="flex shrink-0 p-0.5 rounded-lg bg-muted"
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
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                      isActive
                        ? opt.activeClass
                        : "text-fg-muted hover:text-fg"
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
