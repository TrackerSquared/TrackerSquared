import React, { useState, useRef, useEffect } from "react";
import { Button } from "../ui/Button";
import { StatusButton } from "../common/StatusButton";
import { Alert } from "../ui/Alert"
import { inputClass } from "../ui/formStyles"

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
    // The last test's outcome, shown on the Test button for a few seconds.
    testResult: { ok: boolean; message?: string } | null;
    onClearTestResult: () => void;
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
    testResult,
    onClearTestResult,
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

    useEffect(() => {
        if (!testResult) return;
        const timer = setTimeout(onClearTestResult, 4000);
        return () => clearTimeout(timer);
    }, [testResult, onClearTestResult]);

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
        <div className="px-6 pb-6 pt-5 border-t border-line space-y-5">
            {/* Feedback Banner */}
            {feedback && (
                <Alert tone={feedback.type === "success" ? "success" : "error"} onDismiss={onClearFeedback}>
                    {feedback.message}
                </Alert>
            )}

            {/* Credential Inputs */}
            <form onSubmit={onSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Server URL */}
                    <div className="space-y-1">
                        <label className="text-xs font-semibold text-fg-secondary flex items-center justify-between">
                            <span>{serviceName} Server URL</span>
                            {urlHint && <span className="text-fg-subtle font-normal">{urlHint}</span>}
                        </label>
                        <input
                            type="text"
                            value={url}
                            onChange={(e) => onUrlChange(e.target.value)}
                            placeholder={placeholderUrl}
                            className={`${inputClass("md")} w-full font-mono`}
                        />
                    </div>

                    {/* API Key */}
                    <div className="space-y-1">
                        <label className="text-xs font-semibold text-fg-secondary flex items-center justify-between">
                            <span>API Key</span>
                            {hasExistingCredentials && (
                                <span className="text-success-strong text-3xs font-semibold bg-success-soft px-1.5 py-0.5 rounded border border-success-line">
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
                                className={`${inputClass("md")} w-full pr-14 font-mono`}
                            />
                            <button
                                type="button"
                                onClick={() => setShowApiKey(!showApiKey)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-2xs font-semibold text-fg-muted hover:text-fg-secondary cursor-pointer px-1"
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
                            <Button
                                variant={confirmDelete ? "danger" : "secondary"}
                                onClick={handleDeleteClick}
                                busy={isDeleting}
                                className={confirmDelete ? "animate-pulse" : ""}
                            >
                                {confirmDelete ? "Confirm Disconnect" : "Disconnect"}
                            </Button>
                        )}
                    </div>

                    {/* Bottom Right: Test & Save Buttons */}
                    <div className="flex items-center gap-2.5">
                        <StatusButton
                            label="Test Connection"
                            onClick={onTest}
                            disabled={!url.trim() && !hasExistingCredentials}
                            busy={isTesting}
                            result={testResult}
                            title={`Check the URL and API key against ${serviceName} without saving`}
                        />

                        <Button variant="primary" type="submit" disabled={!url.trim() && !hasExistingCredentials} busy={isSaving}>
                            Save Configuration
                        </Button>
                    </div>
                </div>
            </form>
        </div>
    );
}
