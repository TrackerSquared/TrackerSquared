import React, { useState, useRef, useEffect } from "react";

export interface IntegrationCredentialsFormProps {
    serviceName: string;
    placeholderUrl: string;
    urlHint?: string;
    apiKeyHint?: string;
    url: string;
    onUrlChange: (val: string) => void;
    apiKey: string;
    onApiKeyChange: (val: string) => void;
    hasExistingCredentials: boolean;
    isTesting: boolean;
    isSaving: boolean;
    isDeleting: boolean;
    feedback: { type: "success" | "error"; message: string } | null;
    onClearFeedback: () => void;
    onTest: () => Promise<void> | void;
    onSave: (e: React.FormEvent) => Promise<void> | void;
    onDelete: () => Promise<void> | void;
    onCollapse?: () => void;
    children?: React.ReactNode;
}

export function IntegrationCredentialsForm({
    serviceName,
    placeholderUrl,
    urlHint,
    apiKeyHint,
    url,
    onUrlChange,
    apiKey,
    onApiKeyChange,
    hasExistingCredentials,
    isTesting,
    isSaving,
    isDeleting,
    feedback,
    onClearFeedback,
    onTest,
    onSave,
    onDelete,
    children,
}: IntegrationCredentialsFormProps) {
    const [showApiKey, setShowApiKey] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const deleteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        return () => {
            if (deleteTimeoutRef.current) {
                clearTimeout(deleteTimeoutRef.current);
            }
        };
    }, []);

    const handleDeleteClick = async () => {
        if (!confirmDelete) {
            setConfirmDelete(true);
            if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
            deleteTimeoutRef.current = setTimeout(() => {
                setConfirmDelete(false);
            }, 4000);
            return;
        }

        if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
        setConfirmDelete(false);
        await onDelete();
    };

    return (
        <div className="px-6 pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-5">
            {/* Feedback Banner */}
            {feedback && (
                <div
                    className={`p-3.5 rounded-xl text-xs flex items-start justify-between border ${
                        feedback.type === "success"
                            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300"
                            : "bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-300"
                    }`}
                >
                    <div className="flex items-start gap-2">
                        <span className="font-bold">{feedback.type === "success" ? "✓" : "⚠️"}</span>
                        <span>{feedback.message}</span>
                    </div>
                    <button
                        type="button"
                        onClick={onClearFeedback}
                        className="ml-3 font-bold opacity-60 hover:opacity-100 cursor-pointer"
                    >
                        ✕
                    </button>
                </div>
            )}

            {/* Credential Inputs */}
            <form onSubmit={onSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Server URL */}
                    <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                            <span>{serviceName} Server URL</span>
                            {urlHint && <span className="text-slate-400 dark:text-slate-500 font-normal">{urlHint}</span>}
                        </label>
                        <input
                            type="text"
                            value={url}
                            onChange={(e) => onUrlChange(e.target.value)}
                            placeholder={placeholderUrl}
                            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs"
                        />
                    </div>

                    {/* API Key */}
                    <div className="space-y-1">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                            <span>API Key</span>
                            {hasExistingCredentials && (
                                <span className="text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/60">
                                    Configured
                                </span>
                            )}
                        </label>
                        <div className="relative">
                            <input
                                type={showApiKey ? "text" : "password"}
                                value={apiKey}
                                onChange={(e) => onApiKeyChange(e.target.value)}
                                placeholder={
                                    hasExistingCredentials
                                        ? "Leave blank to keep existing key"
                                        : apiKeyHint || `Paste ${serviceName} API key`
                                }
                                className="w-full px-3.5 py-2 pr-14 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-2xs"
                            />
                            <button
                                type="button"
                                onClick={() => setShowApiKey(!showApiKey)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer px-1"
                            >
                                {showApiKey ? "Hide" : "Show"}
                            </button>
                        </div>
                    </div>
                </div>

                {/* Extra Integration-specific widgets */}
                {children}

                {/* Form Buttons Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {/* Bottom Left: Disconnect Button */}
                    <div>
                        {hasExistingCredentials && (
                            <button
                                type="button"
                                onClick={handleDeleteClick}
                                disabled={isDeleting}
                                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                                    confirmDelete
                                        ? "bg-rose-600 text-white hover:bg-rose-700 animate-pulse shadow-2xs"
                                        : "text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50 shadow-2xs"
                                }`}
                            >
                                {isDeleting
                                    ? "Disconnecting..."
                                    : confirmDelete
                                    ? "Confirm Disconnect"
                                    : "Disconnect"}
                            </button>
                        )}
                    </div>

                    {/* Bottom Right: Test & Save Buttons */}
                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={onTest}
                            disabled={isTesting || (!url.trim() && !hasExistingCredentials)}
                            className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                        >
                            {isTesting ? "Testing Connection..." : "Test Connection"}
                        </button>

                        <button
                            type="submit"
                            disabled={isSaving || (!url.trim() && !hasExistingCredentials)}
                            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                        >
                            {isSaving ? "Saving..." : "Save Configuration"}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
}
