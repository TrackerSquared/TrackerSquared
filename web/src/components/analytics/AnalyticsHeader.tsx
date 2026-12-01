import { useId, useState } from "react";
import type { QueryRange } from "../../types/tracker";
import { toLocalDatetimeInput } from "../../utils/format";
import { RANGE_PRESETS, CURRENT_RANGE_PRESET, customRangeLabel } from "../../utils/ranges";
import { RangePills } from "../common/RangePills";
import { rangePillClass } from "../common/rangePillStyles";
import { RefreshButton } from "../common/RefreshButton";
import { Button } from "../ui/Button";
import { inputClass } from "../ui/formStyles";
import { PageHeader } from "../ui/PageHeader";
import { CalendarIcon } from "../ui/icons";

interface AnalyticsHeaderProps {
    range: QueryRange;
    onRangeChange: (range: QueryRange) => void;
    customFrom?: Date;
    customTo?: Date;
    onCustomRangeApply: (from: Date, to: Date) => void;
    onRefresh: () => void;
    isUpdating: boolean;
}

export function AnalyticsHeader({
    range,
    onRangeChange,
    customFrom,
    customTo,
    onCustomRangeApply,
    onRefresh,
    isUpdating,
}: AnalyticsHeaderProps) {
    const [showCustomPicker, setShowCustomPicker] = useState(false);
    const [fromInput, setFromInput] = useState(
        customFrom ? toLocalDatetimeInput(customFrom) : ""
    );
    const [toInput, setToInput] = useState(
        customTo ? toLocalDatetimeInput(customTo) : ""
    );
    const [customError, setCustomError] = useState<string | null>(null);
    const fieldId = useId();

    const rangePresets = [...RANGE_PRESETS, CURRENT_RANGE_PRESET];

    const isCustomActive = showCustomPicker || (!rangePresets.some((p) => p.value === range) && (!!customFrom || !!customTo));

    const customLabel = customFrom ? customRangeLabel(customFrom, customTo) : null;

    const handleApplyCustom = (e: React.FormEvent) => {
        e.preventDefault();
        const fromDate = new Date(fromInput);
        // A blank "To" means up to now.
        const toDate = toInput ? new Date(toInput) : new Date();
        if (!fromInput || isNaN(fromDate.getTime())) {
            setCustomError("Enter a start date and time.");
            return;
        }
        if (isNaN(toDate.getTime())) {
            setCustomError("The end date isn't a valid date and time.");
            return;
        }
        if (fromDate >= toDate) {
            setCustomError(toInput ? "The start must be before the end." : "The start must be in the past.");
            return;
        }
        setCustomError(null);
        onCustomRangeApply(fromDate, toDate);
    };

    return (
        <div className="space-y-4">
            <PageHeader
                back
                title="Analytics"
                subtitle="How your trackers compare, and how they've changed"
                actions={
                    <>
                        <RangePills
                            presets={rangePresets}
                            value={isCustomActive ? null : range}
                            onChange={(preset) => {
                                setShowCustomPicker(false);
                                onRangeChange(preset);
                            }}
                            trailing={
                                <button
                                    type="button"
                                    title={
                                        customFrom
                                            ? `Custom range: ${customFrom.toLocaleString()} to ${customTo ? customTo.toLocaleString() : "now"}`
                                            : "Pick custom date range"
                                    }
                                    aria-pressed={isCustomActive}
                                    onClick={() => setShowCustomPicker(!showCustomPicker)}
                                    className={`${rangePillClass(isCustomActive)} flex items-center gap-1`}
                                >
                                    <CalendarIcon className="w-3.5 h-3.5" />
                                    <span className="tabular-nums">{customLabel ?? "Custom"}</span>
                                </button>
                            }
                        />

                        <RefreshButton onClick={onRefresh} busy={isUpdating} what="analytics" />
                    </>
                }
            />

            {/* Custom Range Drawer */}
            {showCustomPicker && (
                <form
                    onSubmit={handleApplyCustom}
                    noValidate
                    className="p-4 bg-well border border-line rounded-2xl flex flex-wrap items-center gap-3 animate-fadeIn"
                >
                    <div className="flex items-center gap-2">
                        <label htmlFor={`${fieldId}-from`} className="text-xs font-semibold text-fg-muted">From:</label>
                        <input
                            id={`${fieldId}-from`}
                            type="datetime-local"
                            value={fromInput}
                            onChange={(e) => {
                                setFromInput(e.target.value);
                                setCustomError(null);
                            }}
                            required
                            aria-invalid={customError != null}
                            aria-describedby={customError ? `${fieldId}-error` : undefined}
                            className={inputClass("sm")}
                        />
                    </div>

                    <div className="flex items-center gap-2">
                        <label htmlFor={`${fieldId}-to`} className="text-xs font-semibold text-fg-muted">To:</label>
                        <input
                            id={`${fieldId}-to`}
                            type="datetime-local"
                            value={toInput}
                            onChange={(e) => {
                                setToInput(e.target.value);
                                setCustomError(null);
                            }}
                            title="Leave empty to go up to now"
                            aria-invalid={customError != null}
                            aria-describedby={customError ? `${fieldId}-error` : undefined}
                            className={inputClass("sm")}
                        />
                    </div>

                    <Button variant="primary" size="sm" type="submit">
                        Apply Filter
                    </Button>

                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                            setShowCustomPicker(false);
                            setCustomError(null);
                        }}
                    >
                        Cancel
                    </Button>

                    {customError && (
                        <p id={`${fieldId}-error`} role="alert" className="basis-full text-xs font-medium text-danger-fg">
                            {customError}
                        </p>
                    )}
                </form>
            )}
        </div>
    );
}
