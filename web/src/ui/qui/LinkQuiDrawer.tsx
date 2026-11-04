import React, { useEffect, useState, useMemo } from "react";
import { getQuiConfigurations } from "../../api/qui";
import type { QuiConfigurations, QuiSyncMetric } from "../../types/qui";

interface LinkQuiDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: { tracker_urls: string[]; sync_metrics: QuiSyncMetric[] }) => Promise<void>;
    onUnlink?: () => Promise<void>;
    isAlreadyLinked: boolean;
    initialUrls?: string[];
    initialMetrics?: QuiSyncMetric[];
    trackerName?: string;
    trackerUrl?: string;
}

import { normalizeHost, hostsMatch } from "../../utils/trackerMatching";
import { Drawer } from "../../components/common/Drawer";
import { CustomSelect } from "../../components/common/CustomSelect";
import { IntegrationLogo } from "../../components/ui/IntegrationLogo";

const ALL_SYNC_METRICS: { key: QuiSyncMetric; label: string }[] = [
    { key: "seedsize", label: "Seed Size" },
    { key: "seeding", label: "Seeding Count" },
    { key: "upload", label: "Upload (Bytes)" },
    { key: "download", label: "Download (Bytes)" },
];


// Link a tracker to qui: which announce domains to match and which metrics to
// ingest. The drawer stays mounted so it can slide out; the content only
// mounts while open, so it starts from the saved link each time.
export function LinkQuiDrawer(props: LinkQuiDrawerProps) {
    return (
        <Drawer
            isOpen={props.isOpen}
            onClose={props.onClose}
            width="lg"
            title="Link qui"
            description={props.trackerName ?? "Choose announce domains and metrics to ingest."}
            icon={<IntegrationLogo name="qui" size="md" />}
            iconTile={false}
        >
            {props.isOpen && <LinkQuiContent {...props} />}
        </Drawer>
    );
}

function LinkQuiContent({
    onClose,
    onSave,
    onUnlink,
    isAlreadyLinked,
    initialUrls = [],
    initialMetrics = [],
    trackerName,
    trackerUrl,
}: LinkQuiDrawerProps) {
    const [configurations, setConfigurations] = useState<QuiConfigurations>({});
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isUnlinking, setIsUnlinking] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Selected tracker URLs - DO NOT autoselect any by default if not already linked
    const [selectedUrls, setSelectedUrls] = useState<Set<string>>(
        () => (isAlreadyLinked ? new Set(initialUrls) : new Set())
    );

    // Selected metrics - NO auto selecting by default
    const [selectedMetrics, setSelectedMetrics] = useState<Set<QuiSyncMetric>>(
        () => (isAlreadyLinked ? new Set(initialMetrics) : new Set())
    );

    // Selected customization tab / dropdown
    const [selectedPreset, setSelectedPreset] = useState<string>("");
    const [customUrlInput, setCustomUrlInput] = useState("");
    const [customUrls, setCustomUrls] = useState<string[]>([]);

    // Lock background body scroll while modal is open
    useEffect(() => {
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prevOverflow;
        };
    }, []);

    useEffect(() => {
        let ignore = false;

        getQuiConfigurations()
            .then((data) => {
                if (ignore) return;
                setConfigurations(data);

                // Populate custom URLs from initialUrls if they aren't part of any preset
                const allPresetDomains = new Set<string>();
                Object.values(data).forEach((domains) => domains.forEach((d) => allPresetDomains.add(d)));
                const customs = initialUrls.filter((u) => !allPresetDomains.has(u));
                if (customs.length > 0) {
                    setCustomUrls(customs);
                }

                // Auto-suggest preset based on tracker name or url match
                const keys = Object.keys(data);
                if (keys.length > 0) {
                    const host = normalizeHost(trackerUrl || "");
                    const nameLower = (trackerName || "").toLowerCase().replace(/[^a-z0-9]/g, "");

                    const matchedKey = keys.find((k) => {
                        const kLower = k.toLowerCase().replace(/[^a-z0-9]/g, "");
                        if (nameLower && (kLower.includes(nameLower) || nameLower.includes(kLower))) {
                            return true;
                        }
                        if (host) {
                            const domains = data[k] || [];
                            return domains.some((d) => hostsMatch(d, host));
                        }
                        return false;
                    });

                    if (matchedKey) {
                        setSelectedPreset(matchedKey);
                    } else {
                        setSelectedPreset(keys[0]);
                    }
                }
            })
            .catch((err) => {
                if (!ignore) {
                    console.error("Failed to load qui configurations", err);
                    setError("Failed to load qui tracker configurations. Please ensure qui is reachable.");
                }
            })
            .finally(() => {
                if (!ignore) {
                    setIsLoading(false);
                }
            });

        return () => {
            ignore = true;
        };
    }, [trackerName, trackerUrl, initialUrls]);

    const activePresetDomains = useMemo(() => {
        if (!selectedPreset || !configurations[selectedPreset]) return [];
        return configurations[selectedPreset];
    }, [selectedPreset, configurations]);

    const toggleUrl = (url: string) => {
        setSelectedUrls((prev) => {
            const next = new Set(prev);
            if (next.has(url)) {
                next.delete(url);
            } else {
                next.add(url);
            }
            return next;
        });
    };

    const handleAddCustomUrl = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = customUrlInput.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
        if (!trimmed) return;
        if (!customUrls.includes(trimmed)) {
            setCustomUrls((prev) => [...prev, trimmed]);
        }
        setSelectedUrls((prev) => new Set(prev).add(trimmed));
        setCustomUrlInput("");
    };

    const handleRemoveCustomUrl = (urlToRemove: string) => {
        setCustomUrls((prev) => prev.filter((u) => u !== urlToRemove));
        setSelectedUrls((prev) => {
            const next = new Set(prev);
            next.delete(urlToRemove);
            return next;
        });
    };

    const toggleMetric = (metric: QuiSyncMetric) => {
        setSelectedMetrics((prev) => {
            const next = new Set(prev);
            if (next.has(metric)) {
                next.delete(metric);
            } else {
                next.add(metric);
            }
            return next;
        });
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);

        if (selectedUrls.size === 0) {
            setError("Please select at least one announce domain URL to track.");
            return;
        }

        if (selectedMetrics.size === 0) {
            setError("Please select at least one metric to synchronize.");
            return;
        }

        setIsSaving(true);
        try {
            await onSave({
                tracker_urls: Array.from(selectedUrls),
                sync_metrics: Array.from(selectedMetrics),
            });
            onClose();
        } catch (err) {
            console.error("Failed to save qui settings", err);
            setError(err instanceof Error ? err.message : "Failed to save qui settings");
        } finally {
            setIsSaving(false);
        }
    };

    const handleUnlink = async () => {
        if (!onUnlink) return;
        setIsUnlinking(true);
        setError(null);
        try {
            await onUnlink();
            onClose();
        } catch (err) {
            console.error("Failed to unlink qui", err);
            setError(err instanceof Error ? err.message : "Failed to unlink qui");
        } finally {
            setIsUnlinking(false);
        }
    };

    const presetKeys = Object.keys(configurations);

    return (
        <>
                {/* Body Content */}
                <div className="flex-1 overflow-y-auto overscroll-contain p-6 space-y-5">
                    {/* Error Banner */}
                    {error && (
                        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between">
                            <span>{error}</span>
                            <button
                                type="button"
                                onClick={() => setError(null)}
                                className="font-bold ml-2 cursor-pointer hover:text-rose-900 dark:hover:text-rose-100"
                            >
                                ✕
                            </button>
                        </div>
                    )}

                    {/* Section 1: Presets from qui */}
                    <div className="space-y-2.5">
                        <label className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider block">
                            1. Select Announce Domain(s)
                        </label>

                        {isLoading ? (
                            <div className="h-20 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-100 dark:border-slate-800 animate-pulse" />
                        ) : presetKeys.length > 0 ? (
                            <div className="space-y-3">
                                {/* Preset Selector Dropdown */}
                                <div className="space-y-1">
                                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">qui Customization Preset:</span>
                                    <CustomSelect
                                        value={selectedPreset}
                                        onChange={setSelectedPreset}
                                        options={presetKeys.map((key) => ({ value: key, label: key, meta: `${configurations[key]?.length || 0} domains` }))}
                                        className="w-full"
                                    />
                                </div>

                                {/* Domain Checkboxes for Selected Preset */}
                                {activePresetDomains.length > 0 ? (
                                    <div className="space-y-1.5 pt-1">
                                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                            Preset domains for {selectedPreset}:
                                        </span>
                                        <div className="grid grid-cols-1 gap-1.5">
                                            {activePresetDomains.map((domain) => {
                                                const isChecked = selectedUrls.has(domain);
                                                return (
                                                    <label
                                                        key={domain}
                                                        className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                                                            isChecked
                                                                ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-300 dark:border-blue-900/60 text-blue-900 dark:text-blue-300 shadow-2xs"
                                                                : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/80"
                                                        }`}
                                                    >
                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                            <input
                                                                type="checkbox"
                                                                checked={isChecked}
                                                                onChange={() => toggleUrl(domain)}
                                                                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
                                                            />
                                                            <span className="font-mono text-xs truncate">{domain}</span>
                                                        </div>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-400 dark:text-slate-500">No announce domains configured for this preset.</p>
                                )}
                            </div>
                        ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                No qui tracker customizations available. You can enter custom announce domain URLs below.
                            </p>
                        )}

                        {/* Custom URL Input & List */}
                        <div className="pt-2 space-y-2">
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                                Or add a custom announce domain:
                            </span>
                            <form onSubmit={handleAddCustomUrl} className="flex items-center gap-2">
                                <input
                                    type="text"
                                    value={customUrlInput}
                                    onChange={(e) => setCustomUrlInput(e.target.value)}
                                    placeholder="e.g. tracker.torrentleech.org"
                                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                />
                                <button
                                    type="submit"
                                    disabled={!customUrlInput.trim()}
                                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-40 cursor-pointer"
                                >
                                    + Add
                                </button>
                            </form>

                            {/* Added Custom Domains */}
                            {customUrls.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                    {customUrls.map((cUrl) => {
                                        const isChecked = selectedUrls.has(cUrl);
                                        return (
                                            <div
                                                key={cUrl}
                                                className={`flex items-center justify-between p-2 rounded-xl border text-xs transition-all ${
                                                    isChecked
                                                        ? "bg-blue-50/70 dark:bg-blue-950/40 border-blue-300 dark:border-blue-900/60 text-blue-900 dark:text-blue-300"
                                                        : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                                                }`}
                                            >
                                                <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0 font-mono">
                                                    <input
                                                        type="checkbox"
                                                        checked={isChecked}
                                                        onChange={() => toggleUrl(cUrl)}
                                                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
                                                    />
                                                    <span className="truncate">{cUrl}</span>
                                                </label>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveCustomUrl(cUrl)}
                                                    className="text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-lg transition-colors cursor-pointer"
                                                    title="Remove custom domain"
                                                >
                                                    ✕
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Warning Message: Only visible when multiple URLs are selected */}
                        {selectedUrls.size > 1 && (
                            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2 animate-in fade-in duration-150">
                                <p className="leading-relaxed">
                                    You probably only want to select 1 URL. Announce stats will be summed across all selected URLs.
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Section 2: Metrics to Synchronize */}
                    <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <label className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider block">
                            2. Metrics to Synchronize from qui
                        </label>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Choose which metrics to ingest into Tracker Squared stats from your qBittorrent client.
                        </p>

                        <div className="space-y-2">
                            {ALL_SYNC_METRICS.map((metric) => {
                                const isChecked = selectedMetrics.has(metric.key);
                                return (
                                    <label
                                        key={metric.key}
                                        className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                                            isChecked
                                                ? "bg-blue-50/40 dark:bg-blue-950/30 border-blue-300 dark:border-blue-900/60 text-slate-900 dark:text-slate-100 shadow-2xs font-semibold"
                                                : "bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700/80"
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            onChange={() => toggleMetric(metric.key)}
                                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 cursor-pointer"
                                        />
                                        <span className="text-xs text-slate-900 dark:text-slate-100">{metric.label}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Footer Action Bar */}
                <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 shrink-0">
                    <div>
                        {isAlreadyLinked && onUnlink && (
                            <button
                                type="button"
                                onClick={handleUnlink}
                                disabled={isUnlinking || isSaving}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:text-white bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-600 dark:hover:bg-rose-600 border border-rose-200 dark:border-rose-900/50 rounded-xl transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                            >
                                <span>{isUnlinking ? "Unlinking..." : "Unlink qui"}</span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-all shadow-2xs cursor-pointer"
                        >
                            Cancel
                        </button>

                        <button
                            type="button"
                            onClick={handleSave}
                            disabled={isSaving || selectedUrls.size === 0 || selectedMetrics.size === 0}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                        >
                            {isSaving && (
                                <svg className="w-3.5 h-3.5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                                </svg>
                            )}
                            <span>{isSaving ? "Saving..." : isAlreadyLinked ? "Update Link" : "Save Link"}</span>
                        </button>
                    </div>
                </div>
        </>
    );
}
