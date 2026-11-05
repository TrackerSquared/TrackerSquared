interface MetricToggleProps<T extends string> {
  options: readonly { value: T; label: string; title: string }[];
  value: T;
  onChange: (value: T) => void;
}

// A compact segmented picker for a tile's header, e.g. Up / Buf / BP.
export function MetricToggle<T extends string>({ options, value, onChange }: MetricToggleProps<T>) {
  return (
    <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800" role="group" aria-label="Metric">
      {options.map((m) => (
        <button
          key={m.value}
          type="button"
          title={m.title}
          aria-pressed={value === m.value}
          onClick={() => onChange(m.value)}
          className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
            value === m.value
              ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-2xs"
              : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
