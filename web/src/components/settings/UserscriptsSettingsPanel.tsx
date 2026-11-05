import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useUserscripts } from "../../hooks/useUserscripts";
import { getUserscriptDownloadUrl, type UserscriptUrlParams } from "../../api/userscripts";
import { getTrackers } from "../../api/tracker";
import type { Tracker } from "../../types/tracker";
import { TrackerAvatar } from "../ui/TrackerAvatar";
import { UserscriptDrawer } from "../../ui/UserscriptDrawer";
import { useSettings } from "../../context/SettingsContext";
import { DEFAULT_USER_SETTINGS } from "../../types/settings";
import { oneOfParam, storageKey, stringParam } from "../../utils/viewState";
import { useUrlState } from "../../hooks/useUrlState";
import {
    effectiveUserscriptParams,
    loadUserscriptOverrides,
    saveUserscriptOverrides,
    userscriptKey,
    USERSCRIPT_SKIP_MODAL_KEY,
    type UserscriptValues,
} from "../../utils/userscriptParams";
import { USERSCRIPT_FIELDS } from "./userscripts/userscriptFields";
import { NumberSettingInput } from "./userscripts/NumberSettingInput";
import { trackerPath } from "../../utils/trackers";

const USERSCRIPT_INFO_BANNER_KEY = storageKey("userscripts", "hide_banner");

// What an installed script reports about itself in its ts:userscript-pong.
interface InstalledScriptState extends UserscriptValues {
    version: string;
    name?: string;
}

// Pong values may arrive as numbers or strings; 0 is a real value (e.g. no retries).
function pongNumber(value: unknown): number | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    const n = Number(value);
    return Number.isFinite(n) ? n : undefined;
}

type FilterMode = "configured" | "needs_attention" | "all";
const FILTER_PARAM = oneOfParam<FilterMode>(["configured", "needs_attention", "all"]);

export function UserscriptsSettingsPanel() {
    const { scripts, isLoading: isScriptsLoading } = useUserscripts();
    const { settings, updateSetting } = useSettings();

    const [trackers, setTrackers] = useState<Tracker[]>([]);
    const [isTrackersLoading, setIsTrackersLoading] = useState(true);

    const [installedScripts, setInstalledScripts] = useState<Record<string, InstalledScriptState>>({});
    const [expandedTracker, setExpandedTracker] = useState<string | null>(null);
    const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

    // Per-tracker overrides persisted in localStorage
    const [trackerOverrides, setTrackerOverrides] = useState<Record<string, UserscriptValues>>(loadUserscriptOverrides);

    const updateTrackerOverride = (slug: string, key: keyof UserscriptValues, value: number | undefined) => {
        const scriptKey = userscriptKey(slug);
        setTrackerOverrides((prev) => {
            const current = { ...(prev[scriptKey] || {}) };
            if (value === undefined) {
                delete current[key];
            } else {
                current[key] = value;
            }
            const next = { ...prev };
            if (Object.keys(current).length === 0) {
                delete next[scriptKey];
            } else {
                next[scriptKey] = current;
            }
            saveUserscriptOverrides(next);
            return next;
        });
    };

    const resetTrackerOverride = (slug: string) => {
        const key = userscriptKey(slug);

        // 1. Remove explicit overrides from state & localStorage
        setTrackerOverrides((prev) => {
            const next = { ...prev };
            delete next[key];
            saveUserscriptOverrides(next);
            return next;
        });

        // 2. Forget the installed script's reported values, so a reinstall uses the defaults
        setInstalledScripts((prev) => {
            if (!prev[key]) return prev;
            const { version, name } = prev[key];
            return { ...prev, [key]: { version, name } };
        });
    };

    const [filterMode, setFilterMode] = useUrlState("filter", FILTER_PARAM, "configured");
    const [searchQuery, setSearchQuery] = useUrlState("q", stringParam, "");
    const [modalTarget, setModalTarget] = useState<{ slug: string; name: string; params: UserscriptUrlParams } | null>(null);

    const [showGuide, setShowGuide] = useState<boolean>(() => {
        try {
            return localStorage.getItem(USERSCRIPT_INFO_BANNER_KEY) !== "true";
        } catch {
            return true;
        }
    });

    const handleDismissGuide = () => {
        setShowGuide(false);
        try {
            localStorage.setItem(USERSCRIPT_INFO_BANNER_KEY, "true");
        } catch {
            // Ignore storage write errors
        }
    };

    const handleToggleGuide = () => {
        setShowGuide((prev) => {
            const next = !prev;
            try {
                if (next) {
                    localStorage.removeItem(USERSCRIPT_INFO_BANNER_KEY);
                } else {
                    localStorage.setItem(USERSCRIPT_INFO_BANNER_KEY, "true");
                }
            } catch {
                // Ignore storage errors
            }
            return next;
        });
    };

    useEffect(() => {
        let isMounted = true;
        getTrackers()
            .then((list) => {
                if (isMounted) {
                    setTrackers(list);
                    setIsTrackersLoading(false);
                }
            })
            .catch((err) => {
                console.error("Failed to load trackers for userscripts view", err);
                if (isMounted) {
                    setIsTrackersLoading(false);
                }
            });

        return () => {
            isMounted = false;
        };
    }, []);

    // Configured trackers by slug (a tracker's slug is its definition's, which
    // is also the userscript's).
    const trackerMap = useMemo(() => {
        const map = new Map<string, Tracker>();
        for (const t of trackers) map.set(t.slug, t);
        return map;
    }, [trackers]);

    // CustomEvent handshake listener
    useEffect(() => {
        const handlePong = (e: Event) => {
            const customEvent = e as CustomEvent<{
                slug?: string;
                version?: string;
                name?: string;
                cooldown_minutes?: number | string;
                cooldown_notif?: number | string;
                retry_count?: number | string;
                backoff_minutes?: number | string;
            }>;
            const detail = customEvent.detail;
            if (detail?.slug) {
                setInstalledScripts((prev) => ({
                    ...prev,
                    [userscriptKey(detail.slug!)]: {
                        version: detail.version || "unknown",
                        name: detail.name,
                        cooldownMinutes: pongNumber(detail.cooldown_minutes),
                        cooldownNotifs: pongNumber(detail.cooldown_notif),
                        retryCount: pongNumber(detail.retry_count),
                        backoffMinutes: pongNumber(detail.backoff_minutes),
                    },
                }));
            }
        };

        window.addEventListener("ts:userscript-pong", handlePong);
        // Immediate ping on mount
        window.dispatchEvent(new CustomEvent("ts:userscript-ping"));

        return () => {
            window.removeEventListener("ts:userscript-pong", handlePong);
        };
    }, []);

    // Filter scripts according to configured trackers
    const configuredScripts = useMemo(() => {
        return scripts.filter((s) => trackerMap.has(s.slug));
    }, [scripts, trackerMap]);

    // Configured trackers with userscript that isn't installed or isn't up to date
    const needsAttentionScripts = useMemo(() => {
        return configuredScripts.filter((s) => {
            const installed = installedScripts[s.slug];
            return !installed || installed.version !== s.version;
        });
    }, [configuredScripts, installedScripts]);

    // Effective settings for a script: override, then installed value, then default.
    const getEffectiveParams = (slug: string) => {
        const key = userscriptKey(slug);
        return effectiveUserscriptParams(settings, trackerOverrides[key], installedScripts[key]);
    };
    const urlParams = (slug: string): UserscriptUrlParams => {
        const { cooldown, notifs, retries, backoff } = getEffectiveParams(slug);
        return { cooldown, notifs, retries, backoff };
    };

    // Apply active filter mode & search query
    const displayedScripts = useMemo(() => {
        let baseList = configuredScripts;
        if (filterMode === "needs_attention") {
            baseList = needsAttentionScripts;
        } else if (filterMode === "all") {
            baseList = scripts;
        }

        if (!searchQuery.trim()) return baseList;
        const q = searchQuery.toLowerCase().trim();
        return baseList.filter(
            (s) => s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q)
        );
    }, [filterMode, configuredScripts, needsAttentionScripts, scripts, searchQuery]);

    const handleInstallClick = (slug: string, name: string) => {
        const params = urlParams(slug);
        try {
            const skipModal = localStorage.getItem(USERSCRIPT_SKIP_MODAL_KEY) === "true";
            if (skipModal) {
                window.location.assign(getUserscriptDownloadUrl(slug, params));
                return;
            }
        } catch {
            // Ignore storage read errors
        }
        setModalTarget({ slug, name, params });
    };

    const handleCopyUrl = (slug: string) => {
        const url = `${window.location.origin}${getUserscriptDownloadUrl(slug, urlParams(slug))}`;
        navigator.clipboard.writeText(url).then(() => {
            setCopiedSlug(slug);
            setTimeout(() => setCopiedSlug(null), 2000);
        }).catch((err) => {
            console.error("Failed to copy URL to clipboard", err);
        });
    };

    const isLoading = isScriptsLoading || isTrackersLoading;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Userscripts</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        Browser extensions that scrape tracker metrics directly from your logged-in browser session.
                    </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto">
                    <button
                        type="button"
                        onClick={handleToggleGuide}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer shadow-xs ${
                            showGuide
                                ? "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-700"
                                : "bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                        }`}
                        title="Toggle Prerequisite & Setup Guide"
                    >
                        <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 5.25h.008v.008H12v-.008Z" />
                        </svg>
                        <span>{showGuide ? "Hide Guide" : "Help & Guide"}</span>
                    </button>
                </div>
            </div>

            {/* Dismissible Guide Box */}
            {showGuide && (
                <div className="relative bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-slate-50 dark:from-blue-950/40 dark:via-indigo-950/30 dark:to-slate-900 border border-blue-200/80 dark:border-blue-900/50 rounded-2xl p-5 text-xs text-slate-600 dark:text-slate-300 shadow-2xs">
                    <button
                        type="button"
                        onClick={handleDismissGuide}
                        className="absolute top-3.5 right-3.5 w-6 h-6 flex items-center justify-center rounded-full text-slate-400 dark:text-slate-500 hover:bg-blue-100/60 dark:hover:bg-blue-900/40 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                        aria-label="Dismiss guide"
                        title="Dismiss guide (can be reopened via Help button)"
                    >
                        ✕
                    </button>

                    <div className="space-y-3 pr-6">
                        <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-bold text-sm">
                            <span className="text-base">🧩</span>
                            <span>How Browser Userscripts Work</span>
                        </div>
                        <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                            Some trackers use advanced Cloudflare challenges, OTPs, or lack user APIs. Userscripts run directly inside your browser
                            whenever you browse the tracker website, scraping your stats from the DOM and securely pushing them to Tracker Squared.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                            <div className="p-3 bg-white/80 dark:bg-slate-950/50 rounded-xl border border-blue-100 dark:border-slate-800 shadow-2xs">
                                <span className="font-bold text-slate-800 dark:text-slate-200 block mb-1">1. Userscript Manager</span>
                                Requires an extension like{" "}
                                <a href="https://www.tampermonkey.net/" target="_blank" rel="noreferrer" className="underline text-blue-600 dark:text-blue-400 font-semibold hover:text-blue-800 dark:hover:text-blue-300">
                                    Tampermonkey
                                </a>{" "}
                                or{" "}
                                <a href="https://violentmonkey.github.io/" target="_blank" rel="noreferrer" className="underline text-blue-600 dark:text-blue-400 font-semibold hover:text-blue-800 dark:hover:text-blue-300">
                                    Violentmonkey
                                </a>
                                .
                            </div>
                            <div className="p-3 bg-white/80 dark:bg-slate-950/50 rounded-xl border border-blue-100 dark:border-slate-800 shadow-2xs">
                                <span className="font-bold text-slate-800 dark:text-slate-200 block mb-1">2. Zero Maintenance</span>
                                Scripts automatically synchronize stats every 30 minutes in the background when active.
                            </div>
                            <div className="p-3 bg-white/80 dark:bg-slate-950/50 rounded-xl border border-blue-100 dark:border-slate-800 shadow-2xs">
                                <span className="font-bold text-slate-800 dark:text-slate-200 block mb-1">3. Live Handshake</span>
                                Status badges (🟢 Active, 🟠 Update Available, 🔴 Inactive) detect installed scripts in real time.
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Userscript Defaults Section */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                            <span>⚙️</span>
                            <span>Userscript Defaults</span>
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Default parameters applied when first installing any tracker userscript.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            for (const field of USERSCRIPT_FIELDS) {
                                updateSetting(field.defaultKey, DEFAULT_USER_SETTINGS[field.defaultKey]);
                            }
                        }}
                        className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 underline self-start sm:self-auto cursor-pointer"
                    >
                        Reset Defaults
                    </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                    {USERSCRIPT_FIELDS.map((field) => (
                        <div key={field.defaultKey} className="space-y-1.5">
                            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                                Default {field.label}
                            </label>
                            <NumberSettingInput
                                value={settings[field.defaultKey]}
                                onCommit={(val) => updateSetting(field.defaultKey, val)}
                                unit={field.unit}
                                className="w-28 px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                            />
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{field.help}</p>
                        </div>
                    ))}
                </div>
            </div>

            {/* Controls Row: Filter Mode Selector + Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                {/* Filter Selector */}
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold shrink-0">
                    <button
                        type="button"
                        onClick={() => setFilterMode("configured")}
                        className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                            filterMode === "configured"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                    >
                        Configured ({configuredScripts.length})
                    </button>

                    <button
                        type="button"
                        onClick={() => setFilterMode("needs_attention")}
                        className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                            filterMode === "needs_attention"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                        title="Configured trackers with userscripts not installed or not up to date"
                    >
                        <span>Needs Attention</span>
                        {needsAttentionScripts.length > 0 ? (
                            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60">
                                {needsAttentionScripts.length}
                            </span>
                        ) : (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500">0</span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() => setFilterMode("all")}
                        className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                            filterMode === "all"
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs"
                                : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                        }`}
                    >
                        All Available ({scripts.length})
                    </button>
                </div>

                {/* Search Bar */}
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 dark:text-slate-500">
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                        </svg>
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search userscripts..."
                        className="w-full pl-8.5 pr-8 py-1.5 text-xs bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="absolute inset-y-0 right-0 pr-2.5 flex items-center text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
                            title="Clear search"
                        >
                            <span className="w-3.5 h-3.5 rounded-full bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[9px] font-bold">
                                ✕
                            </span>
                        </button>
                    )}
                </div>
            </div>

            {/* Userscript Listing Table */}
            {isLoading ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center text-slate-500 dark:text-slate-400 text-xs shadow-xs space-y-2">
                    <div className="inline-block w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                    <div>Loading userscript information...</div>
                </div>
            ) : displayedScripts.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center shadow-xs space-y-3">
                    {searchQuery ? (
                        <>
                            <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 text-xl">
                                🔍
                            </div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">No Results Found</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                                No userscripts match <strong className="text-slate-700 dark:text-slate-300">"{searchQuery}"</strong>.
                            </p>
                            <div className="pt-2">
                                <button
                                    type="button"
                                    onClick={() => setSearchQuery("")}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                >
                                    Clear Search
                                </button>
                            </div>
                        </>
                    ) : filterMode === "needs_attention" ? (
                        <>
                            <div className="w-12 h-12 mx-auto rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-xl font-bold">
                                ✓
                            </div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">All Userscripts Up To Date</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                                All userscripts for your configured trackers are currently installed and active on the latest version.
                            </p>
                            <div className="pt-2">
                                <button
                                    type="button"
                                    onClick={() => setFilterMode("configured")}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                >
                                    View All Configured ({configuredScripts.length})
                                </button>
                            </div>
                        </>
                    ) : filterMode === "configured" ? (
                        <>
                            <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 text-xl">
                                🧩
                            </div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">No Configured Trackers Match</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                                None of your currently added trackers have matching browser userscripts. You have{" "}
                                <strong className="text-slate-700 dark:text-slate-300">{scripts.length}</strong> userscripts available on the server for other trackers.
                            </p>
                            <div className="pt-2 flex items-center justify-center gap-3">
                                <button
                                    type="button"
                                    onClick={() => setFilterMode("all")}
                                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors cursor-pointer shadow-xs"
                                >
                                    View All Available ({scripts.length})
                                </button>
                                <Link
                                    to="/settings?tab=definitions"
                                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                    Browse Definitions
                                </Link>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="w-12 h-12 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500 text-xl">
                                🧩
                            </div>
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">No Userscripts Available</h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">No userscript files found on the server.</p>
                        </>
                    )}
                </div>
            ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="bg-slate-50/80 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                                    <th className="py-3 px-5">Tracker</th>
                                    <th className="py-3 px-5 text-right">Status</th>
                                    <th className="py-3 px-5 text-right w-44">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                                {displayedScripts.map((script) => {
                                    const slugKey = script.slug;
                                    const installed = installedScripts[slugKey];
                                    const tracker = trackerMap.get(slugKey);
                                    const isInstalled = !!installed;
                                    const isUpToDate = isInstalled && installed.version === script.version;
                                    const isExpanded = expandedTracker === slugKey;
                                    const effectiveParams = getEffectiveParams(script.slug);
                                    const downloadUrl = getUserscriptDownloadUrl(script.slug, urlParams(script.slug));

                                    return (
                                        <tr key={script.slug} className="group">
                                            <td colSpan={3} className="p-0">
                                                <div className={`flex items-center justify-between py-3.5 px-5 transition-colors ${
                                                    isExpanded ? "bg-blue-50/40 dark:bg-blue-950/20" : "hover:bg-slate-50/60 dark:hover:bg-slate-800/50"
                                                }`}>
                                                    {/* Tracker Identity */}
                                                    <div className="flex items-center gap-3">
                                                        <TrackerAvatar slug={script.slug} label={tracker?.definition?.abbr} name={script.name} size="sm" variant="dark" />
                                                        <div className="flex items-center gap-2">
                                                            {tracker ? (
                                                                <Link
                                                                    to={trackerPath(tracker)}
                                                                    className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm hover:text-blue-600 dark:hover:text-blue-400 transition-colors inline-flex items-center gap-1 group truncate"
                                                                    title={`Go to ${tracker.name} tracker detail`}
                                                                >
                                                                    <span>{tracker.name}</span>
                                                                    <span className="text-slate-400 dark:text-slate-500 group-hover:text-blue-500 dark:group-hover:text-blue-400 text-[11px]">↗</span>
                                                                </Link>
                                                            ) : (
                                                                <span className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                                                                    {script.name}
                                                                </span>
                                                            )}

                                                            {tracker?.definition?.abbr && (
                                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                                                    {tracker.definition.abbr}
                                                                </span>
                                                            )}
                                                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                                                v{script.version}
                                                            </span>

                                                            {effectiveParams.isCustom && (
                                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60" title="Custom per-tracker variables applied">
                                                                    Customized
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Status Badge & Action Buttons */}
                                                    <div className="flex items-center gap-4">
                                                        {/* Status Badge */}
                                                        <div>
                                                            {isUpToDate ? (
                                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                    <span>Active</span>
                                                                </span>
                                                            ) : isInstalled ? (
                                                                <span
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60"
                                                                    title={`Installed version: v${installed.version}`}
                                                                >
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                                                                    <span>Update Available</span>
                                                                </span>
                                                            ) : (
                                                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                                                                    <span>Not Installed</span>
                                                                </span>
                                                            )}
                                                        </div>

                                                        {/* Action Buttons */}
                                                        <div className="flex items-center gap-2">
                                                            {/* Configure toggle button */}
                                                            <button
                                                                type="button"
                                                                onClick={() => setExpandedTracker(isExpanded ? null : slugKey)}
                                                                className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                                                                    isExpanded
                                                                        ? "bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-200 border-blue-300 dark:border-blue-700"
                                                                        : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700"
                                                                }`}
                                                                title="Configure custom variables"
                                                            >
                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.6 6.6 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
                                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                                                                </svg>
                                                            </button>

                                                            {/* Primary Install / Update / Reinstall Button */}
                                                            <div className="w-28">
                                                                {isInstalled && !isUpToDate ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleInstallClick(script.slug, script.name)}
                                                                        className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 active:bg-amber-800 transition-all shadow-xs cursor-pointer"
                                                                    >
                                                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                                                        </svg>
                                                                        <span>Update</span>
                                                                    </button>
                                                                ) : isUpToDate ? (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleInstallClick(script.slug, script.name)}
                                                                        className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/70 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer"
                                                                    >
                                                                        <span>Reinstall</span>
                                                                    </button>
                                                                ) : (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleInstallClick(script.slug, script.name)}
                                                                        className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 transition-all shadow-xs cursor-pointer"
                                                                    >
                                                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                                            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                                                                        </svg>
                                                                        <span>Install</span>
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* Expandable Per-Tracker Custom Settings Row */}
                                                {isExpanded && (
                                                    <div className="px-5 py-4 bg-slate-50/90 dark:bg-slate-950/60 border-t border-slate-200/80 dark:border-slate-800 space-y-4 animate-in fade-in duration-150">
                                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                                            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                                                                <span>⚙️ Custom Variables for {script.name}</span>
                                                                {effectiveParams.isCustom && (
                                                                    <span className="text-[10px] font-normal px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300">
                                                                        Customized
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                {effectiveParams.isCustom && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => resetTrackerOverride(script.slug)}
                                                                        className="text-[11px] font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 underline cursor-pointer"
                                                                    >
                                                                        Reset to Default
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleCopyUrl(script.slug)}
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                                                                >
                                                                    {copiedSlug === script.slug ? (
                                                                        <span className="text-emerald-600 dark:text-emerald-400">✓ Copied</span>
                                                                    ) : (
                                                                        <span>Copy Install URL</span>
                                                                    )}
                                                                </button>
                                                            </div>
                                                        </div>

                                                        {/* Variable Inputs */}
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                            {USERSCRIPT_FIELDS.map((field) => {
                                                                const browserValue = installed?.[field.overrideKey];
                                                                return (
                                                                    <div
                                                                        key={field.overrideKey}
                                                                        className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                                                                    >
                                                                        <div className="flex items-center justify-between text-xs">
                                                                            <span className="font-semibold text-slate-800 dark:text-slate-200">{field.label}</span>
                                                                            <div className="flex items-center gap-1.5 text-[10px]">
                                                                                {browserValue !== undefined && (
                                                                                    <span className="text-slate-500 dark:text-slate-400" title="Detected value running in browser userscript">
                                                                                        Browser: <strong className="text-emerald-600 dark:text-emerald-400">{browserValue}{field.suffix}</strong>
                                                                                    </span>
                                                                                )}
                                                                                <span className="text-slate-400">• Default: {settings[field.defaultKey]}{field.suffix}</span>
                                                                            </div>
                                                                        </div>
                                                                        <NumberSettingInput
                                                                            value={effectiveParams[field.param]}
                                                                            onCommit={(val) => updateTrackerOverride(script.slug, field.overrideKey, val)}
                                                                            unit={field.unit}
                                                                            className="w-24 px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                                                        />
                                                                        <p className="text-[10px] text-slate-400 dark:text-slate-500">{field.help}</p>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>

                                                        {/* Generated URL Info */}
                                                        <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-[11px]">
                                                            <div className="flex items-center gap-2 min-w-0">
                                                                <span className="text-slate-400 shrink-0">Generated URL:</span>
                                                                <span className="font-mono text-slate-700 dark:text-slate-300 truncate">{downloadUrl}</span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() => handleInstallClick(script.slug, script.name)}
                                                                className="px-3 py-1 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shrink-0 shadow-2xs cursor-pointer"
                                                            >
                                                                Install with these Settings
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <UserscriptDrawer
                isOpen={!!modalTarget}
                onClose={() => setModalTarget(null)}
                trackerName={modalTarget?.name ?? ""}
                slug={modalTarget?.slug}
                params={modalTarget?.params}
            />
        </div>
    );
}
