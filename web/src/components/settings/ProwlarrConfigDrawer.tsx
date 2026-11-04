import React, { useState } from "react";
import { updateProwlarrCredentials, deleteProwlarrCredentials, getAllIndexers, getSyncProfiles } from "../../api/prowlarr";
import type { ProwlarrSyncProfile } from "../../types/prowlarr";
import { IntegrationCredentialsForm } from "./IntegrationCredentialsForm";

interface ProwlarrConfigDrawerProps {
    currentUrl: string;
    hasExistingCredentials: boolean;
    connected: boolean | null;
    profiles: ProwlarrSyncProfile[];
    indexerCount: number;
    onSaveSuccess: () => Promise<void> | void;
    onDeleteSuccess: () => Promise<void> | void;
    onCollapse: () => void;
}

export function ProwlarrConfigDrawer({
    currentUrl,
    hasExistingCredentials,
    connected,
    profiles,
    indexerCount,
    onSaveSuccess,
    onDeleteSuccess,
    onCollapse,
}: ProwlarrConfigDrawerProps) {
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
        try {
            const [profs, idxs] = await Promise.all([
                getSyncProfiles(true).catch(() => []),
                getAllIndexers().catch(() => []),
            ]);
            if (profs.length > 0 || idxs.length > 0) {
                setFeedback({
                    type: "success",
                    message: `Connection successful! Detected ${idxs.length} indexers and ${profs.length} sync profiles.`,
                });
            } else {
                setFeedback({
                    type: "success",
                    message: "Connection reached Prowlarr, but no indexers or sync profiles are configured yet.",
                });
            }
        } catch (err: unknown) {
            console.error("Test prowlarr connection failed", err);
            const msg = (err as Error)?.message || "Failed to reach Prowlarr API";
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
            setFeedback({ type: "error", message: "Prowlarr server URL is required." });
            return;
        }

        if (!hasExistingCredentials && !apiKey.trim()) {
            setFeedback({ type: "error", message: "API key is required for initial configuration." });
            return;
        }

        setIsSaving(true);
        try {
            await updateProwlarrCredentials({
                url: cleanUrl,
                api_key: apiKey.trim() || undefined,
            });
            setFeedback({ type: "success", message: "Prowlarr configuration saved successfully!" });
            setApiKey("");
            await onSaveSuccess();
        } catch (err: unknown) {
            console.error("Save prowlarr credentials failed", err);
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
            await deleteProwlarrCredentials();
            setUrl("");
            setApiKey("");
            await onDeleteSuccess();
        } catch (err: unknown) {
            console.error("Delete prowlarr credentials failed", err);
            const msg = (err as Error)?.message || "Failed to disconnect";
            setFeedback({ type: "error", message: `Disconnect failed: ${msg}` });
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <IntegrationCredentialsForm
            serviceName="Prowlarr"
            placeholderUrl="http://localhost:9696"
            urlHint="e.g. http://prowlarr:9696"
            apiKeyHint="Paste 32-char Prowlarr API key"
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
            {/* Sync Profiles & Indexer summary when connected */}
            {connected && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Configured Sync Profiles</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                            {indexerCount} indexer{indexerCount === 1 ? "" : "s"} found
                        </span>
                    </div>

                    {profiles.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500 italic">No sync profiles found in Prowlarr.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {profiles.map((prof) => (
                                <span
                                    key={prof.id}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 shadow-2xs"
                                >
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                                    <span>{prof.name}</span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </IntegrationCredentialsForm>
    );
}
