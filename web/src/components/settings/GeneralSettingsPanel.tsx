import { useState, useEffect, useMemo } from "react";
import { useSettings } from "../../context/SettingsContext";
import type {
    DashboardRangeOption,
    ThemeOption,
    UserSettings,
} from "../../types/settings";
import { bytesToString, formatTimestamp } from "../../utils/format";
import { DataFreshnessSettings } from "./DataFreshnessSettings";

export function GeneralSettingsPanel() {
    const { settings, updateSetting } = useSettings();
    const [savedNotice, setSavedNotice] = useState(false);

    const handleSettingChange = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
        updateSetting(key, value);
        setSavedNotice(true);
    };

    useEffect(() => {
        if (!savedNotice) return;
        const timer = setTimeout(() => setSavedNotice(false), 2000);
        return () => clearTimeout(timer);
    }, [savedNotice]);

    // Base timestamp for live preview (pure initializer)
    const [previewBaseTime] = useState(() => Date.now());

    // Sample timestamps for live preview
    const { sample15m, sample3h, sampleYesterday } = useMemo(() => {
        return {
            sample15m: new Date(previewBaseTime - 15 * 60 * 1000),
            sample3h: new Date(previewBaseTime - 3 * 3600 * 1000),
            sampleYesterday: new Date(previewBaseTime - 26 * 3600 * 1000),
        };
    }, [previewBaseTime]);

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">General & Display</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Customize default views, unit formatting, and presentation preferences.</p>
                </div>
                {savedNotice && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 animate-in fade-in duration-200">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                        Saved
                    </span>
                )}
            </div>

            <DataFreshnessSettings />

            {/* Default Dashboard Range */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Default Dashboard Time Range</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">The query duration selected by default when loading dashboard overview graphs and tracker summaries.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                        { id: "1d", label: "Past 24 Hours (1d)", sub: "High resolution view of immediate ratio & velocity changes" },
                        { id: "1w", label: "Past 7 Days (1w)", sub: "Standard weekly balance and buffer progression (Recommended)" },
                        { id: "1m", label: "Past 30 Days (1m)", sub: "Long-term monthly trends and overall tracker evolution" },
                    ].map((opt) => (
                        <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleSettingChange("defaultDashboardRange", opt.id as DashboardRangeOption)}
                            className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                                settings.defaultDashboardRange === opt.id
                                    ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className={`text-sm font-bold ${settings.defaultDashboardRange === opt.id ? "text-blue-900 dark:text-blue-300" : "text-slate-800 dark:text-slate-200"}`}>
                                    {opt.label}
                                </span>
                                <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                    settings.defaultDashboardRange === opt.id ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                                }`}>
                                    {settings.defaultDashboardRange === opt.id && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{opt.sub}</p>
                        </button>
                    ))}
                </div>
            </div>

            {/* Unit System */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Unit Standard</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Choose how data transfers (upload/download) and buffer amounts are formatted.</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 px-3 py-1.5 rounded-xl text-slate-600 dark:text-slate-300">
                        <span className="text-slate-400 dark:text-slate-500 font-sans">Active Preview:</span>
                        <span className="font-bold text-blue-700 dark:text-blue-400">{bytesToString(1024 * 1024 * 1024 * 500, settings.unitSystem)}</span>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => handleSettingChange("unitSystem", "binary")}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            settings.unitSystem === "binary"
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">IEC Binary (Base 1024)</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                settings.unitSystem === "binary" ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {settings.unitSystem === "binary" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">KiB, MiB, GiB, TiB (Standard for torrent clients & private trackers)</p>
                        <div className="mt-3 flex items-center gap-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-300">
                            <span>1,024 GiB = 1.00 TiB</span>
                            <span className="text-slate-400 dark:text-slate-500">•</span>
                            <span>{bytesToString(1024 * 1024 * 1024 * 2500, "binary")}</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleSettingChange("unitSystem", "decimal")}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            settings.unitSystem === "decimal"
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Metric Decimal (Base 1000)</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                settings.unitSystem === "decimal" ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {settings.unitSystem === "decimal" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">KB, MB, GB, TB (Standard disk drive manufacturer SI notation)</p>
                        <div className="mt-3 flex items-center gap-2 text-xs font-mono bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-300">
                            <span>1,000 GB = 1.00 TB</span>
                            <span className="text-slate-400 dark:text-slate-500">•</span>
                            <span>{bytesToString(1024 * 1024 * 1024 * 2500, "decimal")}</span>
                        </div>
                    </button>
                </div>
            </div>

            {/* Timestamp presentation */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Timestamp Display</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Control how sync updates and job run timestamps are formatted throughout the app.</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 px-3 py-1.5 rounded-xl text-slate-600 dark:text-slate-300">
                        <span className="text-slate-400 dark:text-slate-500">Live Preview:</span>
                        <span className="font-semibold text-blue-700 dark:text-blue-400">{formatTimestamp(sample15m, settings.timeFormat)}</span>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => handleSettingChange("timeFormat", "relative")}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            settings.timeFormat === "relative"
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Relative Time</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                settings.timeFormat === "relative" ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {settings.timeFormat === "relative" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Displays elapsed time (e.g. "15m ago", "3h ago"). Hover displays full absolute local time.</p>
                        <div className="mt-3 flex items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg">
                            <span>{formatTimestamp(sample15m, "relative")}</span>
                            <span className="text-slate-400 dark:text-slate-500">•</span>
                            <span>{formatTimestamp(sample3h, "relative")}</span>
                            <span className="text-slate-400 dark:text-slate-500">•</span>
                            <span>{formatTimestamp(sampleYesterday, "relative")}</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleSettingChange("timeFormat", "absolute")}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            settings.timeFormat === "absolute"
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">Absolute Local Time</span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                settings.timeFormat === "absolute" ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {settings.timeFormat === "absolute" && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Displays formatted local date and time. Hover displays relative elapsed time.</p>
                        <div className="mt-3 flex items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg truncate">
                            <span className="truncate">{formatTimestamp(sample15m, "absolute")}</span>
                        </div>
                    </button>
                </div>
            </div>

            {/* Theme */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Appearance Theme</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Interface color scheme.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                        { id: "system", label: "System Default", desc: "Follows OS preference" },
                        { id: "light", label: "Light", desc: "Clean Slate & Blue theme" },
                        { id: "dark", label: "Dark", desc: "Deep charcoal & slate night theme" },
                    ].map((theme) => (
                        <button
                            key={theme.id}
                            type="button"
                            onClick={() => handleSettingChange("theme", theme.id as ThemeOption)}
                            className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                                settings.theme === theme.id
                                    ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                    : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                            }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{theme.label}</span>
                                <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                    settings.theme === theme.id ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                                }`}>
                                    {settings.theme === theme.id && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{theme.desc}</p>
                        </button>
                    ))}
                </div>
            </div>

            {/* Bonus Points & Buffer Display */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Bonus Points & Buffer Display</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Control whether bonus point conversions are combined into your buffer across dashboards and charts.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                        type="button"
                        onClick={() => handleSettingChange("combineBonusAndBuffer", true)}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            settings.combineBonusAndBuffer
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className={`text-sm font-bold ${settings.combineBonusAndBuffer ? "text-blue-900 dark:text-blue-300" : "text-slate-800 dark:text-slate-200"}`}>
                                Combined Effective Buffer (Recommended)
                            </span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                settings.combineBonusAndBuffer ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {settings.combineBonusAndBuffer && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            Combines real upload buffer with convertible bonus point equity. Smoothens timeline curves when redeeming store items and presents a single unified buffer value.
                        </p>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleSettingChange("combineBonusAndBuffer", false)}
                        className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            !settings.combineBonusAndBuffer
                                ? "border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-1 ring-blue-600/30"
                                : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-800/80"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className={`text-sm font-bold ${!settings.combineBonusAndBuffer ? "text-blue-900 dark:text-blue-300" : "text-slate-800 dark:text-slate-200"}`}>
                                Separate Stats
                            </span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                                !settings.combineBonusAndBuffer ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"
                            }`}>
                                {!settings.combineBonusAndBuffer && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            Keeps upload buffer (traffic only) strictly isolated from bonus point numbers across all hero cards, charts, and leaderboards.
                        </p>
                    </button>
                </div>
            </div>
        </div>
    );
}
