const SIZES = {
    sm: { track: "w-8 h-[1.125rem]", knob: "w-3.5 h-3.5 top-0.5 left-0.5", on: "peer-checked:translate-x-3.5" },
    md: { track: "w-10 h-6", knob: "w-4 h-4 top-1 left-1", on: "peer-checked:translate-x-4" },
};

interface SwitchProps {
    checked: boolean;
    onChange: (checked: boolean) => void;
    // Shown beside the switch. Without it, give the switch an aria-label.
    label?: string;
    "aria-label"?: string;
    title?: string;
    disabled?: boolean;
    size?: keyof typeof SIZES;
}

// The app's on/off switch: blue when on.
export function Switch({ checked, onChange, label, "aria-label": ariaLabel, title, disabled = false, size = "md" }: SwitchProps) {
    const styles = SIZES[size];
    return (
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0" title={title}>
            {label && <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">{label}</span>}
            <span className="relative inline-flex items-center">
                <input
                    type="checkbox"
                    role="switch"
                    aria-label={label ? undefined : ariaLabel}
                    className="sr-only peer"
                    checked={checked}
                    disabled={disabled}
                    onChange={(e) => onChange(e.target.checked)}
                />
                <span
                    className={`${styles.track} bg-slate-200 dark:bg-slate-700 peer-checked:bg-blue-600 peer-disabled:opacity-50 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500/40 rounded-full transition-colors duration-200`}
                />
                <span className={`absolute ${styles.knob} bg-white rounded-full shadow-sm transition-transform duration-200 ${styles.on}`} />
            </span>
        </label>
    );
}
