import { useState } from "react";
import { FOCUS_VISIBLE_RING } from "../ui/formStyles";

interface NumberStepperProps {
    value: number;
    onChange: (value: number) => void;
    // The lowest whole number allowed; there's no maximum.
    min?: number;
    disabled?: boolean;
    "aria-label": string;
}

const STEP_CLASS = `w-7 self-stretch flex items-center justify-center text-sm font-bold text-fg-muted hover:text-fg hover:bg-muted transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${FOCUS_VISIBLE_RING}`;

// A whole number with − and + buttons either side. The middle can be typed
// into; anything that isn't a whole number at or above min is ignored, and the
// box shows the value again when focus leaves it.
export function NumberStepper({ value, onChange, min = 0, disabled = false, "aria-label": ariaLabel }: NumberStepperProps) {
    // What's being typed, only while the box has focus.
    const [typing, setTyping] = useState<string | null>(null);

    return (
        <div className="inline-flex items-stretch h-8 rounded-lg border border-line-strong bg-raised shadow-2xs overflow-hidden focus-within:ring-2 focus-within:ring-focus">
            <button
                type="button"
                className={`${STEP_CLASS} border-r border-line-subtle`}
                onClick={() => onChange(value - 1)}
                disabled={disabled || value <= min}
                aria-label="Decrease"
            >
                −
            </button>
            <input
                type="text"
                inputMode="numeric"
                aria-label={ariaLabel}
                value={typing ?? String(value)}
                disabled={disabled}
                onFocus={(e) => {
                    setTyping(String(value));
                    e.currentTarget.select();
                }}
                onBlur={() => setTyping(null)}
                onChange={(e) => {
                    const text = e.target.value;
                    setTyping(text);
                    if (/^\d+$/.test(text) && Number(text) >= min) onChange(Number(text));
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "ArrowUp") {
                        e.preventDefault();
                        onChange(value + 1);
                        setTyping(String(value + 1));
                    }
                    if (e.key === "ArrowDown" && value > min) {
                        e.preventDefault();
                        onChange(value - 1);
                        setTyping(String(value - 1));
                    }
                }}
                className="w-10 bg-transparent text-center text-xs font-semibold tabular-nums text-fg focus:outline-none disabled:opacity-50"
            />
            <button
                type="button"
                className={`${STEP_CLASS} border-l border-line-subtle`}
                onClick={() => onChange(value + 1)}
                disabled={disabled}
                aria-label="Increase"
            >
                +
            </button>
        </div>
    );
}
