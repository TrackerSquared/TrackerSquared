interface MetricToggleProps<T extends string> {
  options: readonly { value: T; label: string; title: string }[];
  value: T;
  onChange: (value: T) => void;
}

// A compact segmented picker for a tile's header, e.g. Up / Buf / BP.
export function MetricToggle<T extends string>({ options, value, onChange }: MetricToggleProps<T>) {
  return (
    <div className="inline-flex p-0.5 rounded-lg bg-muted" role="group" aria-label="Metric">
      {options.map((m) => (
        <button
          key={m.value}
          type="button"
          title={m.title}
          aria-pressed={value === m.value}
          onClick={() => onChange(m.value)}
          className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
            value === m.value
              ? "bg-raised text-accent-fg shadow-2xs"
              : "text-fg-muted hover:text-fg"
          }`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
