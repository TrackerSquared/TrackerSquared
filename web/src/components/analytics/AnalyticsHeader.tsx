import { useId, useState } from "react";
import type { QueryRange } from "../../types/tracker";
import { toLocalDatetimeInput } from "../../utils/format";
import { RANGE_PRESETS, CURRENT_RANGE_PRESET } from "../../utils/ranges";
import { RangePills } from "../common/RangePills";
import { rangePillClass } from "../common/rangePillStyles";
import { RefreshButton } from "../common/RefreshButton";
import { Button } from "../ui/Button";
import { inputClass } from "../ui/formStyles";
import { PageHeader } from "../ui/PageHeader";

// A short label for the custom range, e.g. "3 Oct – 1 Nov". The year shows
// only when it isn't this year; a range within one day shows its times.
function customRangeLabel(from: Date, to: Date | undefined): string {
    const now = new Date();
    const day = (d: Date) =>
        d.toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
            ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
        });
    const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
    if (!to) return `${day(from)} – now`;
    if (from.toDateString() === to.toDateString()) return `${day(from)}, ${time(from)}–${time(to)}`;
    return `${day(from)} – ${day(to)}`;
}

interface AnalyticsHeaderProps {
    range: QueryRange;
    onRangeChange: (range: QueryRange) => void;
    customFrom?: Date;
    customTo?: Date;
    onCustomRangeApply: (from: Date, to: Date) => void;
    onRefresh: () => void;
    isUpdating: boolean;
    lastUpdated?: Date;
}

export function AnalyticsHeader({
    range,
    onRangeChange,
    customFrom,
    customTo,
    onCustomRangeApply,
    onRefresh,
    isUpdating,
    lastUpdated,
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
                subtitle="Cross-tracker macro performance, storage footprint, and ratio health"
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
                                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 9v7.5" />
                                    </svg>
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
                    className="p-4 bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-wrap items-center gap-3 animate-fadeIn"
                >
                    <div className="flex items-center gap-2">
                        <label htmlFor={`${fieldId}-from`} className="text-xs font-semibold text-slate-500 dark:text-slate-400">From:</label>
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
                        <label htmlFor={`${fieldId}-to`} className="text-xs font-semibold text-slate-500 dark:text-slate-400">To:</label>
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
                        <p id={`${fieldId}-error`} role="alert" className="basis-full text-xs font-medium text-rose-600 dark:text-rose-400">
                            {customError}
                        </p>
                    )}

                    {lastUpdated && (
                        <span className="text-[11px] text-slate-400 dark:text-slate-500 ml-auto hidden md:inline">
                            Synced {lastUpdated.toLocaleTimeString()}
                        </span>
                    )}
                </form>
            )}
        </div>
    );
}
