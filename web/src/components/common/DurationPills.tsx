import { useId, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { formatLength, parseDuration } from "../../utils/duration";
import { Button } from "../ui/Button";
import { inputClass, LABEL_CLASS } from "../ui/formStyles";
import { RangePills } from "./RangePills";
import { rangePillClass } from "./rangePillStyles";

const PANEL_WIDTH = 240;

export interface DurationPreset {
    seconds: number;
    label: string;
    title: string;
}

interface DurationPillsProps {
    // Current value in seconds.
    value: number;
    onChange: (seconds: number) => void;
    presets: readonly DurationPreset[];
    disabled?: boolean;
}

// A duration picked from a few presets, or typed in the popover "Custom"
// opens (e.g. "36h" or "2d 6h"). A custom value shows beside the pills, in a
// space kept for it so nothing moves (unless it's unusually long). No upper
// limit.
export function DurationPills({ value, onChange, presets, disabled = false }: DurationPillsProps) {
    const isPreset = presets.some((p) => p.seconds === value);
    const options = presets.map((p) => ({ value: String(p.seconds), label: p.label, title: p.title }));

    return (
        <div className="flex items-center gap-2.5">
            <span className="min-w-14 whitespace-nowrap text-right text-xs font-semibold tabular-nums text-fg-muted">
                {isPreset ? "" : formatLength(value)}
            </span>
            <RangePills
                presets={options}
                value={isPreset ? String(value) : null}
                onChange={(v) => onChange(Number(v))}
                disabled={disabled}
                trailing={<CustomPill active={!isPreset} current={value} onApply={onChange} disabled={disabled} />}
            />
        </div>
    );
}

interface CustomPillProps {
    // Whether the value in use is a custom one.
    active: boolean;
    // The value in use, so the field opens with it.
    current: number;
    onApply: (seconds: number) => void;
    disabled: boolean;
}

function CustomPill({ active, current, onApply, disabled }: CustomPillProps) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "right");
    const [text, setText] = useState("");
    const [error, setError] = useState(false);
    const fieldId = useId();

    const open = () => {
        // Start from the value in use, so a small tweak is a small edit.
        if (!isOpen) {
            setText(formatLength(current));
            setError(false);
        }
        toggle();
    };

    const apply = (e: FormEvent) => {
        e.preventDefault();
        const seconds = parseDuration(text);
        if (seconds == null) {
            setError(true);
            return;
        }
        onApply(seconds);
        close();
    };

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
                title="Type any length"
                className={`${rangePillClass(active || isOpen)} disabled:opacity-50 disabled:cursor-not-allowed`}
            >
                Custom
            </button>

            {position &&
                createPortal(
                    <motion.div
                        ref={panelRef}
                        role="dialog"
                        aria-label="Custom length"
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.12 }}
                        style={{ position: "fixed", top: position.top, left: position.left, width: PANEL_WIDTH }}
                        className="z-[60] rounded-xl bg-surface border border-line shadow-xl p-3"
                    >
                        <form onSubmit={apply} noValidate className="space-y-2.5">
                            <label htmlFor={`${fieldId}-length`} className={LABEL_CLASS}>
                                Custom length
                            </label>
                            <input
                                id={`${fieldId}-length`}
                                type="text"
                                value={text}
                                onChange={(e) => {
                                    setText(e.target.value);
                                    setError(false);
                                }}
                                autoFocus
                                placeholder="e.g. 36h"
                                aria-invalid={error}
                                aria-describedby={`${fieldId}-hint`}
                                className={`w-full tabular-nums ${inputClass("sm")}`}
                            />
                            <p
                                id={`${fieldId}-hint`}
                                role={error ? "alert" : undefined}
                                className={`text-2xs ${error ? "font-medium text-danger-fg" : "text-fg-subtle"}`}
                            >
                                {error ? "Try 36h, 2d 6h or 90m." : "w, d, h or m, e.g. 36h, 2d 6h, 90m"}
                            </p>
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
