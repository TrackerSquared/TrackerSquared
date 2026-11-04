import { useState } from "react";
import { CustomSelect } from "./CustomSelect";

type DurationUnit = "minutes" | "hours" | "days";

const UNIT_SECONDS: Record<DurationUnit, number> = {
    minutes: 60,
    hours: 3600,
    days: 86400,
};

const UNIT_OPTIONS = (["minutes", "hours", "days"] as const).map((unit) => ({ value: unit, label: unit }));

// Picks the largest unit that represents the value exactly, so 7200 shows as
// "2 hours" rather than "120 minutes".
function splitSeconds(seconds: number): { amount: string; unit: DurationUnit } {
    for (const unit of ["days", "hours", "minutes"] as DurationUnit[]) {
        if (seconds > 0 && seconds % UNIT_SECONDS[unit] === 0) {
            return { amount: String(seconds / UNIT_SECONDS[unit]), unit };
        }
    }
    return { amount: String(Math.max(1, Math.round(seconds / 60))), unit: "minutes" };
}

interface DurationInputProps {
    // Current value in seconds.
    value: number;
    // Called with the new value in seconds, or null while the input isn't a valid positive number.
    onChange: (seconds: number | null) => void;
    disabled?: boolean;
    id?: string;
    className?: string;
}

// A number plus a unit picker that reads and writes seconds. There's no upper
// limit: the app is self-hosted, so large values are the user's choice.
export function DurationInput({ value, onChange, disabled, id, className = "" }: DurationInputProps) {
    const [initial] = useState(() => splitSeconds(value));
    const [amount, setAmount] = useState(initial.amount);
    const [unit, setUnit] = useState<DurationUnit>(initial.unit);

    const emit = (nextAmount: string, nextUnit: DurationUnit) => {
        const n = Number(nextAmount);
        onChange(Number.isFinite(n) && n > 0 ? Math.round(n * UNIT_SECONDS[nextUnit]) : null);
    };

    return (
        <div className={`inline-flex items-center gap-1.5 ${className}`}>
            <input
                id={id}
                type="number"
                min="1"
                step="any"
                value={amount}
                disabled={disabled}
                onChange={(e) => {
                    setAmount(e.target.value);
                    emit(e.target.value, unit);
                }}
                className="w-20 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            />
            <CustomSelect
                value={unit}
                disabled={disabled}
                onChange={(nextUnit) => {
                    setUnit(nextUnit);
                    emit(amount, nextUnit);
                }}
                options={UNIT_OPTIONS}
                aria-label="Unit"
            />
        </div>
    );
}
