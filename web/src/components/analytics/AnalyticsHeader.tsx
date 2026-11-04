import { useState } from "react";
import type { QueryRange } from "../../types/tracker";
import { toLocalDatetimeInput } from "../../utils/format";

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

    const rangePresets: Array<{ value: QueryRange; label: string; title: string }> = [
        { value: "1d", label: "24h", title: "Last 24 Hours" },
        { value: "1w", label: "7d", title: "Last 7 Days" },
        { value: "1M", label: "30d", title: "Last 30 Days (1 Month)" },
        { value: "all", label: "All-Time", title: "All-Time Lifetime Totals" },
    ];

    const isCustomActive = showCustomPicker || (!["1d", "1w", "1M", "all"].includes(range) && (!!customFrom || !!customTo));

    const handleApplyCustom = (e: React.FormEvent) => {
        e.preventDefault();
        if (!fromInput) return;
        const fromDate = new Date(fromInput);
        const toDate = toInput ? new Date(toInput) : new Date();
        if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) return;
        onCustomRangeApply(fromDate, toDate);
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                        Analytics
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Cross-tracker macro performance, storage footprint, and ratio health
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    {/* Range Presets Bar */}
                    <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xs">
                        {rangePresets.map((preset) => {
                            const active = range === preset.value && !showCustomPicker;
                            return (
                                <button
                                    key={preset.value}
                                    type="button"
                                    title={preset.title}
                                    onClick={() => {
                                        setShowCustomPicker(false);
                                        onRangeChange(preset.value);
                                    }}
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
                                        active
                                            ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                                    }`}
                                >
                                    {preset.label}
                                </button>
                            );
                        })}

                        {/* Custom Date Picker Toggle */}
                        <button
                            type="button"
                            title="Pick custom date range"
                            onClick={() => setShowCustomPicker(!showCustomPicker)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                                isCustomActive
                                    ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs ring-1 ring-slate-950/5 dark:ring-white/10"
                                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50"
                            }`}
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 9v7.5" />
                            </svg>
                            <span>Custom</span>
                        </button>
                    </div>

                    {/* Refresh Button */}
                    <button
                        type="button"
                        onClick={onRefresh}
                        disabled={isUpdating}
                        title="Refresh analytics data"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
                    >
                        <svg
                            className={`w-3.5 h-3.5 text-slate-500 dark:text-slate-400 ${isUpdating ? "animate-spin text-blue-600 dark:text-blue-400" : ""}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="2"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
                            />
                        </svg>
                        <span>{isUpdating ? "Updating..." : "Refresh"}</span>
                    </button>
                </div>
            </div>

            {/* Custom Range Drawer */}
            {showCustomPicker && (
                <form
                    onSubmit={handleApplyCustom}
                    className="p-4 bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-wrap items-center gap-3 animate-fadeIn"
                >
                    <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">From:</label>
                        <input
                            type="datetime-local"
                            value={fromInput}
                            onChange={(e) => setFromInput(e.target.value)}
                            required
                            className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                    </div>

                    <div className="flex items-center gap-2">
                        <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">To:</label>
                        <input
                            type="datetime-local"
                            value={toInput}
                            onChange={(e) => setToInput(e.target.value)}
                            className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                        />
                    </div>

                    <button
                        type="submit"
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                        Apply Filter
                    </button>

                    <button
                        type="button"
                        onClick={() => setShowCustomPicker(false)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                        Cancel
                    </button>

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
