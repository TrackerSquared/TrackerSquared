import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { toLocalDatetimeInput } from "../../utils/format";
import { customRangeLabel } from "../../utils/ranges";
import type { CustomRange } from "../../utils/trackerChart";
import { Button } from "../ui/Button";
import { CalendarIcon } from "../ui/icons";
import { inputClass } from "../ui/formStyles";
import { rangePillClass } from "./rangePillStyles";

const PANEL_WIDTH = 264;

interface CustomRangePillProps {
    // The custom range in use, or null while a preset is.
    value: CustomRange | null;
    onApply: (range: CustomRange) => void;
    disabled?: boolean;
}

// The "Custom" option at the end of a RangePills bar: picks a start and an
// optional end (blank runs to now). The panel is portalled so cards can't
// clip it.
export function CustomRangePill({ value, onApply, disabled = false }: CustomRangePillProps) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "right");
    const [fromInput, setFromInput] = useState("");
    const [toInput, setToInput] = useState("");
    const [error, setError] = useState<string | null>(null);
    const fieldId = useId();
    const active = value != null;

    const open = () => {
        // Start from the range in use, so a small tweak is a small edit.
        if (!isOpen) {
            setFromInput(value ? toLocalDatetimeInput(value.from) : "");
            setToInput(value?.to ? toLocalDatetimeInput(value.to) : "");
            setError(null);
        }
        toggle();
    };

    const apply = (e: React.FormEvent) => {
        e.preventDefault();
        const from = new Date(fromInput);
        const to = toInput ? new Date(toInput) : null;
        if (!fromInput || isNaN(from.getTime())) {
            setError("Enter a start date and time.");
            return;
        }
        if (to && isNaN(to.getTime())) {
            setError("The end isn't a valid date and time.");
            return;
        }
        if (from >= (to ?? new Date())) {
            setError(to ? "The start must be before the end." : "The start must be in the past.");
            return;
        }
        onApply({ from, to });
        close();
    };

    const field = (name: "from" | "to", label: string, input: string, setInput: (v: string) => void) => (
        <div className="flex items-center gap-2">
            <label htmlFor={`${fieldId}-${name}`} className="w-9 shrink-0 text-xs font-semibold text-fg-muted">
                {label}
            </label>
            <input
                id={`${fieldId}-${name}`}
                type="datetime-local"
                value={input}
                onChange={(e) => {
                    setInput(e.target.value);
                    setError(null);
                }}
                required={name === "from"}
                autoFocus={name === "from"}
                aria-invalid={error != null}
                aria-describedby={error ? `${fieldId}-error` : `${fieldId}-hint`}
                className={`min-w-0 flex-1 ${inputClass("sm")}`}
            />
        </div>
    );

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={open}
                disabled={disabled}
                aria-pressed={active}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                title={
                    value
                        ? `Custom range: ${value.from.toLocaleString()} to ${value.to ? value.to.toLocaleString() : "now"}`
                        : "Pick a custom range"
                }
                className={`${rangePillClass(active || isOpen)} flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed`}
            >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span className="tabular-nums">{value ? customRangeLabel(value.from, value.to) : "Custom"}</span>
            </button>

            {position &&
                createPortal(
                    <motion.div
                        ref={panelRef}
                        role="dialog"
                        aria-label="Custom range"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.12 }}
                        style={{ position: "fixed", top: position.top, left: position.left, width: PANEL_WIDTH }}
                        className="z-[60] rounded-xl bg-surface border border-line shadow-xl p-3"
                    >
                        <form onSubmit={apply} noValidate className="space-y-2.5">
                            {field("from", "From", fromInput, setFromInput)}
                            {field("to", "To", toInput, setToInput)}
                            {error ? (
                                <p id={`${fieldId}-error`} role="alert" className="text-xs font-medium text-danger-fg">
                                    {error}
                                </p>
                            ) : (
                                <p id={`${fieldId}-hint`} className="text-2xs text-fg-subtle">
                                    Leave To empty to run up to now.
                                </p>
                            )}
                            <div className="flex justify-end gap-2">
                                <Button variant="ghost" size="sm" onClick={close}>
                                    Cancel
                                </Button>
                                <Button variant="primary" size="sm" type="submit">
                                    Apply
                                </Button>
                            </div>
                        </form>
                    </motion.div>,
                    document.body
                )}
        </>
    );
}
