import { useState, useEffect, useCallback, useRef } from "react";
import { getWebhooks, deleteWebhook, testWebhook } from "../../api/settings";
import type { WebhookDTO } from "../../types/webhook";
import { detectWebhookService } from "../../types/webhook";
import { AddWebhookDrawer } from "./AddWebhookDrawer";

export function NotificationsSettingsPanel() {
    const [webhooks, setWebhooks] = useState<WebhookDTO[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [testingWebhooks, setTestingWebhooks] = useState<Record<string, boolean>>({});
    const [testResults, setTestResults] = useState<Record<string, { success: boolean; message: string }>>({});
    const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const deleteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const activeTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
    const [copiedName, setCopiedName] = useState<string | null>(null);
    const [showGuide, setShowGuide] = useState(false);

    const safeTimeout = useCallback((fn: () => void, delay: number) => {
        const id = setTimeout(() => {
            activeTimersRef.current.delete(id);
            fn();
        }, delay);
        activeTimersRef.current.add(id);
        return id;
    }, []);

    const fetchWebhooks = useCallback(async () => {
        try {
            const list = await getWebhooks();
            setWebhooks(list);
        } catch (err) {
            console.error("Failed to load webhooks", err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let isMounted = true;
        const activeTimers = activeTimersRef.current;

        getWebhooks()
            .then((list) => {
                if (isMounted) {
                    setWebhooks(list);
                    setLoading(false);
                }
            })
            .catch((err) => {
                if (isMounted) {
                    console.error("Failed to load webhooks", err);
                    setLoading(false);
                }
            });

        return () => {
            isMounted = false;
            if (deleteTimeoutRef.current) {
                clearTimeout(deleteTimeoutRef.current);
            }
            activeTimers.forEach((id) => clearTimeout(id));
            activeTimers.clear();
        };
    }, []);

    const handleTest = async (name: string) => {
        setTestingWebhooks((prev) => ({ ...prev, [name]: true }));
        try {
            await testWebhook(name);
            setTestResults((prev) => ({
                ...prev,
                [name]: { success: true, message: "Test notification sent successfully!" },
            }));
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Delivery failed";
            setTestResults((prev) => ({
                ...prev,
                [name]: { success: false, message: `Test failed: ${msg}` },
            }));
        } finally {
            setTestingWebhooks((prev) => ({ ...prev, [name]: false }));
            safeTimeout(() => {
                setTestResults((prev) => {
                    const next = { ...prev };
                    delete next[name];
                    return next;
                });
            }, 4000);
        }
    };

    const handleDelete = async (name: string) => {
        setIsDeleting(true);
        try {
            await deleteWebhook(name);
            setConfirmDeleteName(null);
            await fetchWebhooks();
        } catch (err) {
            console.error("Failed to delete webhook", err);
        } finally {
            setIsDeleting(false);
        }
    };

    const handleDeleteClick = (name: string) => {
        if (confirmDeleteName !== name) {
            setConfirmDeleteName(name);
            if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
            deleteTimeoutRef.current = setTimeout(() => {
                setConfirmDeleteName(null);
            }, 4000);
            return;
        }

        if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
        setConfirmDeleteName(null);
        handleDelete(name);
    };

    const handleCopy = (name: string, url: string) => {
        navigator.clipboard.writeText(url);
        setCopiedName(name);
        safeTimeout(() => setCopiedName(null), 2000);
    };

    const maskUrl = (raw: string): string => {
        if (!raw) return "";
        try {
            if (raw.includes("://")) {
                const [scheme, rest] = raw.split("://");
                if (rest.length > 8) {
                    return `${scheme}://${rest.slice(0, 4)}••••••••${rest.slice(-4)}`;
                }
            }
        } catch {
            // fallback
        }
        return raw.length > 12 ? `${raw.slice(0, 6)}••••••••` : raw;
    };

    const getServiceBadge = (url: string) => {
        const service = detectWebhookService(url);
        switch (service) {
            case "discord":
                return {
                    label: "Discord",
                    classes: "bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/60",
                };
            case "telegram":
                return {
                    label: "Telegram",
                    classes: "bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800/60",
                };
            case "slack":
                return {
                    label: "Slack",
                    classes: "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60",
                };
            case "gotify":
                return {
                    label: "Gotify",
                    classes: "bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800/60",
                };
            case "pushover":
                return {
                    label: "Pushover",
                    classes: "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/60",
                };
            default:
                return {
                    label: "Webhook",
                    classes: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700",
                };
        }
    };

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Notifications & Webhooks</h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">Configure outbound notification endpoints and automated event alerts.</p>
                </div>
                <button
                    type="button"
                    onClick={() => setIsDrawerOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-2xs ${
                        isDrawerOpen
                            ? "bg-slate-800 dark:bg-slate-700 text-white hover:bg-slate-900 dark:hover:bg-slate-600"
                            : "bg-blue-600 text-white hover:bg-blue-700"
                    }`}
                >
                    <span>{isDrawerOpen ? "✕ Close Form" : "+ Add Webhook"}</span>
                </button>
            </div>

            {/* Inline Add Webhook Drawer */}
            {isDrawerOpen && (
                <AddWebhookDrawer
                    onSaveSuccess={async () => {
                        await fetchWebhooks();
                        setIsDrawerOpen(false);
                    }}
                    onCollapse={() => setIsDrawerOpen(false)}
                />
            )}

            {/* Webhooks Section */}
            <div className="space-y-4">
                <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                        Configured Endpoints ({webhooks.length})
                    </h3>
                    <button
                        type="button"
                        onClick={() => setShowGuide((prev) => !prev)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer flex items-center gap-1"
                    >
                        <span>{showGuide ? "Hide Format Guide" : "Format & Scheme Guide"}</span>
                        <span className="text-[10px]">{showGuide ? "▲" : "▼"}</span>
                    </button>
                </div>

                {/* Collapsible Format Guide */}
                {showGuide && (
                    <div className="p-4 bg-slate-50 dark:bg-slate-950/40 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-3">
                        <div className="font-bold text-slate-800 dark:text-slate-200">Supported Shoutrrr Notification URL Formats</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                            <div className="p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                                <span className="font-bold text-indigo-600 dark:text-indigo-400 font-sans block mb-1">Discord Webhook</span>
                                <code>discord://token@webhookid</code>
                            </div>
                            <div className="p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                                <span className="font-bold text-sky-600 dark:text-sky-400 font-sans block mb-1">Telegram Bot</span>
                                <code>telegram://token@chatid</code>
                            </div>
                            <div className="p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                                <span className="font-bold text-teal-600 dark:text-teal-400 font-sans block mb-1">Gotify Server</span>
                                <code>gotify://host/token</code>
                            </div>
                            <div className="p-2.5 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
                                <span className="font-bold text-slate-700 dark:text-slate-300 font-sans block mb-1">Generic HTTP / POST</span>
                                <code>generic+https://host/path</code>
                            </div>
                        </div>
                    </div>
                )}

                {/* Loading state */}
                {loading && (
                    <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 animate-pulse">
                        Loading notification endpoints...
                    </div>
                )}

                {/* Empty State */}
                {!loading && webhooks.length === 0 && (
                    <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs space-y-3">
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xl mx-auto">
                            🔔
                        </div>
                        <div>
                            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">No Webhooks Configured</h4>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                                Add a webhook destination (Discord, Telegram, Gotify, or generic HTTP) to receive automated alerts for tracker status changes and automation events.
                            </p>
                        </div>
                        {!isDrawerOpen && (
                            <button
                                type="button"
                                onClick={() => setIsDrawerOpen(true)}
                                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-xs cursor-pointer"
                            >
                                + Add First Webhook
                            </button>
                        )}
                    </div>
                )}

                {/* Webhooks Card List */}
                {!loading && webhooks.length > 0 && (
                    <div className="space-y-2.5">
                        {webhooks.map((w) => {
                            const badge = getServiceBadge(w.url);
                            const isTestingThis = Boolean(testingWebhooks[w.name]);
                            const testResult = testResults[w.name];

                            return (
                                <div
                                    key={w.name}
                                    className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-2.5 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                                >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div className="flex items-center gap-3 min-w-0">
                                            <span
                                                className={`px-2.5 py-1 rounded-lg text-xs font-bold border uppercase tracking-wider shrink-0 ${badge.classes}`}
                                            >
                                                {badge.label}
                                            </span>
                                            <div className="min-w-0">
                                                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{w.name}</h4>
                                                <div className="flex items-center gap-2 mt-0.5">
                                                    <span className="text-xs font-mono text-slate-400 dark:text-slate-500 truncate">
                                                        {maskUrl(w.url)}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleCopy(w.name, w.url)}
                                                        className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                                        title="Copy full URL to clipboard"
                                                    >
                                                        {copiedName === w.name ? "✓ Copied" : "Copy"}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Actions */}
                                        <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => handleTest(w.name)}
                                                disabled={isTestingThis}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-xl transition-all shadow-2xs disabled:opacity-50 cursor-pointer"
                                            >
                                                {isTestingThis ? (
                                                    <svg className="w-3.5 h-3.5 animate-spin text-blue-600" fill="none" viewBox="0 0 24 24">
                                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                                                    </svg>
                                                ) : (
                                                    <svg className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
                                                    </svg>
                                                )}
                                                <span>{isTestingThis ? "Sending..." : "Test"}</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => handleDeleteClick(w.name)}
                                                disabled={isDeleting && confirmDeleteName === w.name}
                                                className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                                                    confirmDeleteName === w.name
                                                        ? "bg-rose-600 text-white hover:bg-rose-700 shadow-xs animate-in fade-in"
                                                        : "text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                                                }`}
                                                title={confirmDeleteName === w.name ? "Click tick to confirm deletion" : "Delete webhook"}
                                            >
                                                {isDeleting && confirmDeleteName === w.name ? (
                                                    <svg className="w-4 h-4 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                                                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                                                    </svg>
                                                ) : confirmDeleteName === w.name ? (
                                                    <svg className="w-4 h-4 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                                                    </svg>
                                                ) : (
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                    </svg>
                                                )}
                                            </button>
                                        </div>
                                    </div>

                                    {/* Test Result Feedback */}
                                    {testResult && (
                                        <div
                                            className={`p-2.5 rounded-xl text-xs font-medium flex items-center gap-2 border animate-in fade-in duration-200 ${
                                                testResult.success
                                                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
                                                    : "bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
                                            }`}
                                        >
                                            <span>{testResult.success ? "✓" : "⚠️"}</span>
                                            <span>{testResult.message}</span>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Event Subscription Toggles (Upcoming) */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-4">
                <div>
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Event Subscriptions</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Automated events that trigger notification dispatches across your configured webhooks.</p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                    {[
                        { title: "Automation Execution Failure", desc: "Trigger an alert when a scheduled automation or action dispatch encounters an error.", checked: true },
                        { title: "Tracker Ratio Threshold Alert", desc: "Trigger an alert when a tracker's ratio drops below a defined safety threshold.", checked: true },
                        { title: "Tracker Sync Failure", desc: "Notify when credentials expire or scraping fails across consecutive sync cycles.", checked: false },
                    ].map((item, idx) => (
                        <div key={idx} className="flex items-start justify-between p-3.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                            <div className="pr-4">
                                <div className="flex items-center gap-2">
                                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">{item.title}</p>
                                    <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-400 bg-slate-200/60 dark:bg-slate-800 px-1.5 py-0.5 rounded">Upcoming</span>
                                </div>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.desc}</p>
                            </div>
                            <input
                                type="checkbox"
                                disabled
                                checked={item.checked}
                                className="w-4 h-4 rounded text-blue-600 border-slate-300 dark:border-slate-700 dark:bg-slate-800 focus:ring-0 opacity-60 cursor-not-allowed mt-0.5"
                            />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
