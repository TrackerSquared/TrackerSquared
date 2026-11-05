import { useState, useEffect, useCallback, useRef } from "react";
import { getWebhooks, deleteWebhook, testWebhook } from "../../api/settings";
import type { WebhookDTO } from "../../types/webhook";
import { detectWebhookService } from "../../types/webhook";
import { AddWebhookDrawer } from "./AddWebhookDrawer";
import { Button } from "../ui/Button";
import { ConfirmIconButton } from "../common/ConfirmIconButton";
import { PlusIcon, TrashIcon, XIcon } from "../ui/icons";

export function NotificationsSettingsPanel() {
    const [webhooks, setWebhooks] = useState<WebhookDTO[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [testingWebhooks, setTestingWebhooks] = useState<Record<string, boolean>>({});
    const [testResults, setTestResults] = useState<Record<string, { success: boolean; message: string }>>({});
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
        try {
            await deleteWebhook(name);
            await fetchWebhooks();
        } catch (err) {
            console.error("Failed to delete webhook", err);
        }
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
                <Button
                    variant={isDrawerOpen ? "secondary" : "primary"}
                    icon={isDrawerOpen ? <XIcon /> : <PlusIcon />}
                    onClick={() => setIsDrawerOpen((prev) => !prev)}
                >
                    {isDrawerOpen ? "Close Form" : "Add Webhook"}
                </Button>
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
                            <Button variant="primary" icon={<PlusIcon />} onClick={() => setIsDrawerOpen(true)}>
                                Add First Webhook
                            </Button>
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
                                            <Button
                                                size="sm"
                                                onClick={() => handleTest(w.name)}
                                                busy={isTestingThis}
                                                icon={
                                                    <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5" />
                                                    </svg>
                                                }
                                            >
                                                Test
                                            </Button>

                                            <ConfirmIconButton
                                                quiet
                                                size="sm"
                                                label="Delete webhook"
                                                confirmLabel="Click the tick to confirm deletion"
                                                icon={<TrashIcon />}
                                                onConfirm={() => handleDelete(w.name)}
                                            />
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
