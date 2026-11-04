import React, { useState } from "react";
import { updateQuiCredentials, deleteQuiCredentials, testQuiCredentials, getQuiConfigurations } from "../../api/qui";
import type { QuiConfigurations } from "../../types/qui";
import { IntegrationCredentialsForm } from "./IntegrationCredentialsForm";

interface QuiConfigDrawerProps {
    currentUrl: string;
    hasExistingCredentials: boolean;
    connected: boolean | null;
    configurationsCount: number;
    configurations: QuiConfigurations;
    onSaveSuccess: () => Promise<void> | void;
    onDeleteSuccess: () => Promise<void> | void;
    onCollapse: () => void;
}

export function QuiConfigDrawer({
    currentUrl,
    hasExistingCredentials,
    connected,
    configurationsCount,
    configurations,
    onSaveSuccess,
    onDeleteSuccess,
    onCollapse,
}: QuiConfigDrawerProps) {
    const [url, setUrl] = useState(currentUrl);
    const [prevCurrentUrl, setPrevCurrentUrl] = useState(currentUrl);
    if (currentUrl !== prevCurrentUrl) {
        setPrevCurrentUrl(currentUrl);
        setUrl(currentUrl);
    }
    const [apiKey, setApiKey] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

    const handleTest = async () => {
        setFeedback(null);
        setIsTesting(true);
        const cleanUrl = url.trim();
        const cleanKey = apiKey.trim();

        try {
            await testQuiCredentials({
                url: cleanUrl || currentUrl,
                api_key: cleanKey || undefined,
            });
            const configs = await getQuiConfigurations(true).catch(() => ({}));
            const count = Object.keys(configs).length;
            setFeedback({
                type: "success",
                message: `Connection to qui successful! Loaded ${count} tracker preset configurations.`,
            });
        } catch (err: unknown) {
            console.error("Test qui connection failed", err);
            const msg = (err as Error)?.message || "Failed to reach qui API";
            setFeedback({
                type: "error",
                message: `Connection failed: ${msg}. Verify URL and API key.`,
            });
        } finally {
            setIsTesting(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setFeedback(null);

        const cleanUrl = url.trim().replace(/\/+$/, "");
        if (!cleanUrl) {
            setFeedback({ type: "error", message: "qui server URL is required." });
            return;
        }

        setIsSaving(true);
        try {
            await updateQuiCredentials({
                url: cleanUrl,
                api_key: apiKey.trim() || undefined,
            });
            setFeedback({ type: "success", message: "qui configuration saved successfully!" });
            setApiKey("");
            await onSaveSuccess();
        } catch (err: unknown) {
            console.error("Save qui credentials failed", err);
            const msg = (err as Error)?.message || "Failed to save credentials";
            setFeedback({ type: "error", message: `Save failed: ${msg}` });
        } finally {
            setIsSaving(false);
        }
    };

    const handleDelete = async () => {
        setIsDeleting(true);
        setFeedback(null);
        try {
            await deleteQuiCredentials();
            setUrl("");
            setApiKey("");
            await onDeleteSuccess();
        } catch (err: unknown) {
            console.error("Delete qui credentials failed", err);
            const msg = (err as Error)?.message || "Failed to disconnect";
            setFeedback({ type: "error", message: `Disconnect failed: ${msg}` });
        } finally {
            setIsDeleting(false);
        }
    };

    const configurationKeys = Object.keys(configurations);

    return (
        <IntegrationCredentialsForm
            serviceName="qui"
            placeholderUrl="http://localhost:7474"
            urlHint="e.g. http://qui:7474"
            apiKeyHint="Optional if qui has no auth"
            url={url}
            onUrlChange={setUrl}
            apiKey={apiKey}
            onApiKeyChange={setApiKey}
            hasExistingCredentials={hasExistingCredentials}
            isTesting={isTesting}
            isSaving={isSaving}
            isDeleting={isDeleting}
            feedback={feedback}
            onClearFeedback={() => setFeedback(null)}
            onTest={handleTest}
            onSave={handleSave}
            onDelete={handleDelete}
            onCollapse={onCollapse}
        >
            {/* Presets summary when connected */}
            {connected && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Available qui Tracker Presets</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            {configurationsCount} preset{configurationsCount === 1 ? "" : "s"} loaded
                        </span>
                    </div>

                    {configurationKeys.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500 italic">No tracker presets configured in qui.</p>
                    ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {configurationKeys.map((key) => (
                                <span
                                    key={key}
                                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 shadow-2xs font-mono"
                                >
                                    {key}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </IntegrationCredentialsForm>
    );
}
