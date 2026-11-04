import React, { useEffect, useImperativeHandle, useState, type Ref } from "react";
import { getCredentials, testCredentials, updateCredentials } from "../../api/tracker";
import { isAxiosError } from "../../api/client";
import type { Credentials, CredentialTestResult, Tracker, UpdateCredentialsInput } from "../../types/tracker";
import { INPUT_CLASS, LABEL_CLASS, PRIMARY_BUTTON_CLASS, SECONDARY_BUTTON_CLASS, alertClass } from "./formStyles";
import { SecretInput } from "./SecretInput";

// Lets a parent (the edit drawer's footer) test and save the form.
export interface CredentialsFormHandle {
    // Tests without saving and returns the result, leaving the form untouched
    // so the caller can show it (the drawer colours its button).
    test: () => Promise<CredentialTestResult>;
    // Resolves true when saved, or when there was nothing to save.
    save: () => Promise<boolean>;
    hasChanges: () => boolean;
}

interface CredentialsFormProps {
    tracker: Tracker;
    onSaved: () => void;
    // Reports whether a password, API key or cookies are saved, after loading
    // and after each save. The wizard uses it for its warnings and summary.
    onSavedSecretChange?: (hasSavedSecret: boolean) => void;
    // The drawer puts Test and Save in its own footer instead.
    hideActions?: boolean;
    ref?: Ref<CredentialsFormHandle>;
}

interface FormState {
    username: string;
    password: string;
    apiKey: string;
    cookies: string;
}

const EMPTY_FORM: FormState = { username: "", password: "", apiKey: "", cookies: "" };

type Feedback = { kind: "success" | "error"; message: string };

function ConfiguredBadge({ masked }: { masked?: string }) {
    if (!masked) return null;
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            Saved ({masked})
        </span>
    );
}

// Test and save a tracker's credentials. Used by the add wizard and the edit drawer.
export function CredentialsForm({ tracker, onSaved, onSavedSecretChange, hideActions = false, ref }: CredentialsFormProps) {
    const [existing, setExisting] = useState<Credentials | null>(null);
    const [formData, setFormData] = useState<FormState>(EMPTY_FORM);
    const [isLoading, setIsLoading] = useState(true);
    const [isTesting, setIsTesting] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [feedback, setFeedback] = useState<Feedback | null>(null);

    useEffect(() => {
        let isMounted = true;
        getCredentials(tracker.id)
            .then((data) => {
                if (!isMounted) return;
                setExisting(data);
                setFormData((prev) => ({ ...prev, username: data.username || "" }));
            })
            .catch((err) => {
                // 404 just means nothing has been saved yet.
                if (isMounted && !(isAxiosError(err) && err.response?.status === 404)) {
                    setFeedback({ kind: "error", message: "Failed to load the saved credentials." });
                }
            })
            .finally(() => {
                if (isMounted) setIsLoading(false);
            });
        return () => {
            isMounted = false;
        };
    }, [tracker.id]);

    const hasSavedSecret = Boolean(existing?.password || existing?.api_key || existing?.cookies);

    useEffect(() => {
        if (!isLoading) onSavedSecretChange?.(hasSavedSecret);
    }, [isLoading, hasSavedSecret, onSavedSecretChange]);

    // Only changed fields are sent; the server fills the rest from what's saved.
    const buildPayload = (): UpdateCredentialsInput => {
        const payload: UpdateCredentialsInput = {};
        if (formData.username !== (existing?.username ?? "")) payload.username = formData.username;
        if (formData.password.trim()) payload.password = formData.password.trim();
        if (formData.apiKey.trim()) payload.api_key = formData.apiKey.trim();
        if (formData.cookies.trim()) payload.cookies = formData.cookies.trim();
        return payload;
    };
    const hasChanges = () => Object.keys(buildPayload()).length > 0;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
        setFeedback(null);
    };

    const showResult = (result: CredentialTestResult, successMessage: string) => {
        setFeedback(result.ok ? { kind: "success", message: successMessage } : { kind: "error", message: result.message });
    };

    const test = () => testCredentials(tracker.id, buildPayload());

    // The wizard's own Test button shows the result inside the form.
    const handleTest = async () => {
        setFeedback(null);
        setIsTesting(true);
        showResult(await test(), "The tracker accepted these credentials.");
        setIsTesting(false);
    };

    const save = async (): Promise<boolean> => {
        setFeedback(null);
        const payload = buildPayload();
        if (Object.keys(payload).length === 0) return true;

        setIsSaving(true);
        const result = await updateCredentials(tracker.id, payload);
        setIsSaving(false);
        showResult(result, "Credentials tested and saved.");
        if (!result.ok) return false;

        // Masked values come back from the server, so reload rather than keeping secrets in state.
        setFormData((prev) => ({ ...EMPTY_FORM, username: prev.username }));
        getCredentials(tracker.id).then(setExisting).catch(() => {});
        onSaved();
        return true;
    };

    useImperativeHandle(ref, () => ({ test, save, hasChanges }));

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!hasChanges()) {
            setFeedback({ kind: "error", message: "Nothing has changed." });
            return;
        }
        await save();
    };

    if (isLoading) {
        return (
            <div className="space-y-4 animate-pulse">
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/3"></div>
                <div className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
                <div className="h-4 bg-slate-200 dark:bg-slate-800 rounded w-1/4"></div>
                <div className="h-10 bg-slate-100 dark:bg-slate-800/60 rounded-lg"></div>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {feedback && <div className={alertClass(feedback.kind)}>{feedback.message}</div>}

            <div className="space-y-1.5">
                <label htmlFor="cred-username" className={LABEL_CLASS}>Username</label>
                <input
                    id="cred-username"
                    type="text"
                    name="username"
                    value={formData.username}
                    onChange={handleChange}
                    placeholder="e.g. tracker_username"
                    className={INPUT_CLASS}
                />
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <label htmlFor="cred-password" className={LABEL_CLASS}>Password</label>
                    <ConfiguredBadge masked={existing?.password} />
                </div>
                <SecretInput
                    id="cred-password"
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    placeholder={existing?.password ? "Leave blank to keep the saved password" : "Enter password"}
                />
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <label htmlFor="cred-apiKey" className={LABEL_CLASS}>API Key / Token</label>
                    <ConfiguredBadge masked={existing?.api_key} />
                </div>
                <SecretInput
                    id="cred-apiKey"
                    name="apiKey"
                    value={formData.apiKey}
                    onChange={handleChange}
                    placeholder={existing?.api_key ? "Leave blank to keep the saved key" : "Enter API key or passkey"}
                    mono
                />
            </div>

            <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                    <label htmlFor="cred-cookies" className={LABEL_CLASS}>Cookies / Session String</label>
                    <ConfiguredBadge masked={existing?.cookies} />
                </div>
                <SecretInput
                    id="cred-cookies"
                    name="cookies"
                    value={formData.cookies}
                    onChange={handleChange}
                    placeholder={existing?.cookies ? "Leave blank to keep the saved cookies" : "e.g. session=abc123xyz; auth=..."}
                    mono
                />
            </div>

            {!hideActions && (
                <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={handleTest}
                        disabled={isTesting || isSaving || (!hasSavedSecret && !Object.keys(buildPayload()).some((k) => k !== "username"))}
                        className={SECONDARY_BUTTON_CLASS}
                        title="Check the credentials against the tracker without saving"
                    >
                        {isTesting ? "Testing..." : "Test Connection"}
                    </button>
                    <button type="submit" disabled={isTesting || isSaving} className={PRIMARY_BUTTON_CLASS}>
                        {isSaving ? "Testing & saving..." : "Save Credentials"}
                    </button>
                </div>
            )}
        </form>
    );
}
