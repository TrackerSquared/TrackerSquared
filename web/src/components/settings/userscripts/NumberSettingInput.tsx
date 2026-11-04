import { useState } from "react";

interface NumberSettingInputProps {
    value: number;
    // Called with each valid, non-negative whole number as it's typed.
    onCommit: (value: number) => void;
    unit: string;
    className?: string;
    min?: number;
}

// A number field that lets the user clear it while typing. Valid values save
// as they're typed; leaving it empty or invalid snaps back to the saved value.
export function NumberSettingInput({ value, onCommit, unit, className = "", min = 0 }: NumberSettingInputProps) {
    // What the user is typing; null shows the saved value.
    const [draft, setDraft] = useState<string | null>(null);

    return (
        <div className="flex items-center gap-2">
            <input
                type="number"
                min={min}
                step="1"
                value={draft ?? String(value)}
                onChange={(e) => {
                    const raw = e.target.value;
                    setDraft(raw);
                    const n = Number(raw);
                    if (raw !== "" && Number.isInteger(n) && n >= min) onCommit(n);
                }}
                onBlur={() => setDraft(null)}
                className={className}
            />
            <span className="text-xs text-slate-400 dark:text-slate-500">{unit}</span>
        </div>
    );
}
