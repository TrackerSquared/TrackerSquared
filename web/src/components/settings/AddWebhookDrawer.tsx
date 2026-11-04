import { useState } from "react";
import { addWebhook } from "../../api/settings";
import { detectWebhookService } from "../../types/webhook";

interface AddWebhookDrawerProps {
    onSaveSuccess: () => Promise<void> | void;
    onCollapse: () => void;
}

export function AddWebhookDrawer({ onSaveSuccess, onCollapse }: AddWebhookDrawerProps) {
    const [name, setName] = useState("");
    const [url, setUrl] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const detectedService = detectWebhookService(url);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);

        const cleanName = name.trim();
        const cleanUrl = url.trim();

        if (!cleanName) {
            setErrorMsg("Please enter a descriptive name for this webhook.");
            return;
        }

        if (!cleanUrl) {
            setErrorMsg("Please enter a webhook target URL.");
            return;
        }

        setIsSaving(true);
        try {
            await addWebhook({ name: cleanName, url: cleanUrl });
            setName("");
            setUrl("");
            await onSaveSuccess();
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : "Failed to add webhook";
            setErrorMsg(msg);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="p-4 sm:p-6 bg-slate-50 dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl space-y-5 shadow-2xs">
            {/* Header bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shadow-xs" />
                    <h3 className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 tracking-tight">
                        Add Notification Webhook
                    </h3>
                    <span className="text-slate-400 dark:text-slate-500 text-xs">•</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                        Shoutrrr Universal Protocol
                    </span>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onCollapse}
                        className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                        ✕ Collapse
                    </button>
                </div>
            </div>

            {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl text-xs text-rose-700 dark:text-rose-300 font-medium flex items-center justify-between">
                    <span>{errorMsg}</span>
                    <button
                        type="button"
                        onClick={() => setErrorMsg(null)}
                        className="text-rose-500 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Webhook Name */}
                    <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                            <span>Webhook Name</span>
                            <span className="text-slate-400 dark:text-slate-500 font-normal">e.g. Discord #alerts</span>
                        </label>
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Unique name"
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs"
                        />
                    </div>

                    {/* Webhook URL */}
                    <div className="space-y-1">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Webhook URL</label>
                            {url.trim() && (
                                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60">
                                    {detectedService}
                                </span>
                            )}
                        </div>
                        <input
                            type="text"
                            value={url}
                            onChange={(e) => setUrl(e.target.value)}
                            placeholder="discord://token@id or https://..."
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs"
                        />
                    </div>
                </div>

                {/* Quick Examples */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Quick Formats:</span>
                    <button
                        type="button"
                        onClick={() => setUrl("discord://token@id")}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 font-mono text-[10px] cursor-pointer"
                    >
                        discord://token@id
                    </button>
                    <button
                        type="button"
                        onClick={() => setUrl("telegram://token@chatid")}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 font-mono text-[10px] cursor-pointer"
                    >
                        telegram://token@chatid
                    </button>
                    <button
                        type="button"
                        onClick={() => setUrl("generic+https://example.com/webhook")}
                        className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 font-mono text-[10px] cursor-pointer"
                    >
                        generic+https://...
                    </button>
                </div>

                {/* Footer Action Bar */}
                <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                    <button
                        type="button"
                        onClick={onCollapse}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-700 transition-all shadow-2xs cursor-pointer"
                    >
                        Cancel
                    </button>

                    <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                        {isSaving && (
                            <svg className="w-3.5 h-3.5 animate-spin text-white" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                            </svg>
                        )}
                        <span>{isSaving ? "Adding..." : "Add Webhook"}</span>
                    </button>
                </div>
            </form>
        </div>
    );
}
