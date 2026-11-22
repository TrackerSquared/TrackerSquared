import React, { useState } from "react";
import { updateQuiCredentials, deleteQuiCredentials, testQuiCredentials, getQuiGroups } from "../../api/qui";
import type { QuiGroups } from "../../types/qui";
import { sortQuiGroups } from "../../utils/qui";
import { IntegrationCredentialsForm } from "./IntegrationCredentialsForm";

interface QuiConfigDrawerProps {
    currentUrl: string;
    hasExistingCredentials: boolean;
    connected: boolean | null;
    groups: QuiGroups;
    onSaveSuccess: () => Promise<void> | void;
    onDeleteSuccess: () => Promise<void> | void;
    onCollapse: () => void;
}

export function QuiConfigDrawer({
    currentUrl,
    hasExistingCredentials,
    connected,
    groups,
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
            const found = await getQuiGroups().catch(() => ({}));
            const count = Object.keys(found).length;
            setFeedback({
                type: "success",
                message: `Connected to qui. Found ${count} tracker group${count === 1 ? "" : "s"}.`,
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

    const groupList = sortQuiGroups(Object.values(groups));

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
            {/* qui's tracker groups when connected */}
            {connected && (
                <div className="p-4 rounded-xl bg-well border border-line space-y-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-fg-secondary">qui Tracker Groups</span>
                        <span className="text-2xs text-fg-muted font-medium">
                            {groupList.length} group{groupList.length === 1 ? "" : "s"}
                        </span>
                    </div>

                    {groupList.length === 0 ? (
                        <p className="text-xs text-fg-subtle italic">No tracker groups set up in qui.</p>
                    ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                            {groupList.map((g) => (
                                <span
                                    key={g.group}
                                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-raised border border-line-strong text-2xs font-medium text-fg-secondary shadow-2xs font-mono"
                                    title={`${g.torrents} torrent${g.torrents === 1 ? "" : "s"}`}
                                >
                                    {g.group}
                                    <span className="text-fg-subtle">{g.torrents}</span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </IntegrationCredentialsForm>
    );
}
