import { queries } from "../../api/queries";
import React, { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from "react";
import { testCredentials, updateCredentials } from "../../api/tracker";
import { useQuery } from "@tanstack/react-query";
import type { CredentialTestResult, ResponseWarning, Tracker, UpdateCredentialsInput } from "../../types/tracker";
import { HELP_CLASS, INPUT_CLASS, LABEL_CLASS } from "../../components/ui/formStyles";
import { Button } from "../../components/ui/Button";
import { SecretInput } from "./SecretInput";
import { Alert } from "../../components/ui/Alert";
import { successMessage, summariseWarnings } from "./credentialWarnings";
import { StepWaitButton } from "../../components/common/StepWaitButton";

// Lets a parent (the edit drawer's footer) test and save the form.
export interface CredentialsFormHandle {
    // Tests without saving and returns the result for the caller to show (the
    // drawer colours its button). Field warnings are also listed in the form.
    test: () => Promise<CredentialTestResult>;
    // Resolves true when saved, or when there was nothing to save.
    save: () => Promise<boolean>;
    hasChanges: () => boolean;
}

interface CredentialsFormProps {
    tracker: Tracker;
    onSaved: () => void;
    // Reports whether a secret is saved, after loading and after each save.
    // The wizard uses it for its warnings and summary.
    onSavedSecretChange?: (hasSavedSecret: boolean) => void;
    // The drawer puts Test and Save in its own footer instead.
    hideActions?: boolean;
    // Called with when a test or save started (Date.now()), and null when it
    // ends, so a parent showing its own buttons can show the wait too.
    onRunningSinceChange?: (since: number | null) => void;
    // Beside the API key's label and under its input, e.g. where the wizard
    // says the key came from Prowlarr.
    apiKeyTag?: ReactNode;
    apiKeyHelp?: ReactNode;
    ref?: Ref<CredentialsFormHandle>;
}

// Only a username and an API key are asked for: no built-in definition uses a
// password or cookies (a mam_id cookie is entered as the API key). The server
// still stores both, and a password or cookies saved before stay in use.
interface FormState {
    username: string;
    apiKey: string;
}

const EMPTY_FORM: FormState = { username: "", apiKey: "" };

type Feedback = { kind: "success" | "error"; message: string };

function ConfiguredBadge({ masked }: { masked?: string }) {
    if (!masked) return null;
    return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-success-soft text-success-strong border border-success-line">
            <span className="w-1.5 h-1.5 rounded-full bg-success"></span>
            Saved ({masked})
        </span>
    );
}

// Test and save a tracker's credentials. Used by the add wizard and the edit drawer.
export function CredentialsForm({ tracker, onSaved, onSavedSecretChange, hideActions = false, onRunningSinceChange, apiKeyTag, apiKeyHelp, ref }: CredentialsFormProps) {
    // Only masked values come back; null when nothing has been saved yet.
    const credentialsQuery = useQuery(queries.tracker.credentials(tracker.slug));
    const existing = credentialsQuery.data ?? null;
    const isLoading = credentialsQuery.isLoading;
    const [formData, setFormData] = useState<FormState>(EMPTY_FORM);
    const [isTesting, setIsTesting] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    // When the running test or save started, for the wait button. Set here
    // rather than by the buttons, since the edit drawer calls test and save itself.
    const [runningSince, setRunningSince] = useState<number | null>(null);
    useEffect(() => {
        onRunningSinceChange?.(runningSince);
    }, [runningSince, onRunningSinceChange]);
    // Mapped fields the last test couldn't read. Kept until the form changes.
    const [warnings, setWarnings] = useState<ResponseWarning[]>([]);
    const warningSummary = summariseWarnings(warnings);

    // The username isn't secret, so the form starts from the saved one.
    const [usernameSeeded, setUsernameSeeded] = useState(false);
    if (!usernameSeeded && credentialsQuery.data !== undefined) {
        setUsernameSeeded(true);
        const username = credentialsQuery.data?.username;
        if (username) setFormData((prev) => ({ ...prev, username }));
    }

    // A password or cookies saved before the form dropped them still count.
    const hasSavedSecret = Boolean(existing?.password || existing?.api_key || existing?.cookies);

    useEffect(() => {
        if (!isLoading) onSavedSecretChange?.(hasSavedSecret);
    }, [isLoading, hasSavedSecret, onSavedSecretChange]);

    // Only changed fields are sent; the server fills the rest from what's saved.
    const buildPayload = (): UpdateCredentialsInput => {
        const payload: UpdateCredentialsInput = {};
        if (formData.username !== (existing?.username ?? "")) payload.username = formData.username;
        if (formData.apiKey.trim()) payload.api_key = formData.apiKey.trim();
        return payload;
    };
    const hasChanges = () => Object.keys(buildPayload()).length > 0;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData((prev) => ({ ...prev, [name]: value }));
        setFeedback(null);
        setWarnings([]);
    };

    const showResult = (result: CredentialTestResult, successMessage: string) => {
        setFeedback(result.ok ? { kind: "success", message: successMessage } : { kind: "error", message: result.message });
    };

    const test = async (): Promise<CredentialTestResult> => {
        setWarnings([]);
        setRunningSince(Date.now());
        const result = await testCredentials(tracker.slug, buildPayload());
        setRunningSince(null);
        if (result.ok) setWarnings(result.warnings);
        return result;
    };

    // The wizard's own Test button shows the result inside the form.
    const handleTest = async () => {
        setFeedback(null);
        setIsTesting(true);
        const result = await test();
        showResult(result, result.ok ? `${successMessage(result.warnings)}.` : "");
        setIsTesting(false);
    };

    const save = async (): Promise<boolean> => {
        setFeedback(null);
        setWarnings([]);
        const payload = buildPayload();
        if (Object.keys(payload).length === 0) return true;

        setIsSaving(true);
        setRunningSince(Date.now());
        const result = await updateCredentials(tracker.slug, payload);
        setRunningSince(null);
        setIsSaving(false);
        showResult(result, "Credentials tested and saved.");
        if (!result.ok) return false;

        // Saving cleared the cached credentials, so the masked values reload
        // rather than the secrets staying in state.
        setFormData((prev) => ({ ...EMPTY_FORM, username: prev.username }));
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
            <div className="space-y-4 animate-skeleton">
                <div className="h-4 bg-track rounded w-1/3"></div>
                <div className="h-10 bg-muted rounded-lg"></div>
                <div className="h-4 bg-track rounded w-1/4"></div>
                <div className="h-10 bg-muted rounded-lg"></div>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {credentialsQuery.error && <Alert tone="error">Failed to load the saved credentials.</Alert>}
            {feedback && <Alert tone={feedback.kind}>{feedback.message}</Alert>}
            {warningSummary && (
                <Alert tone={warningSummary.tone} title={warningSummary.title}>
                    <ul className="mt-1 space-y-0.5">
                        {warningSummary.rows.map((row) => (
                            <li key={row.field} title={row.message}>
                                <span className="font-mono">{row.field}</span>: {row.label}
                            </li>
                        ))}
                    </ul>
                </Alert>
            )}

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
                    <label htmlFor="cred-apiKey" className={LABEL_CLASS}>API Key / Token</label>
                    <div className="flex items-center gap-1.5">
                        {apiKeyTag}
                        <ConfiguredBadge masked={existing?.api_key} />
                    </div>
                </div>
                <SecretInput
                    id="cred-apiKey"
                    name="apiKey"
                    value={formData.apiKey}
                    onChange={handleChange}
                    placeholder={existing?.api_key ? "Leave blank to keep the saved key" : "Enter API key or passkey"}
                    mono
                />
                {apiKeyHelp && <p className={HELP_CLASS}>{apiKeyHelp}</p>}
            </div>

            {!hideActions && (
                <div className="flex items-center justify-end gap-2 pt-1">
                    <StepWaitButton steps={tracker.definition?.steps?.length ?? 0} runningSince={runningSince} />
                    <Button
                        onClick={handleTest}
                        disabled={isTesting || isSaving || (!hasSavedSecret && !Object.keys(buildPayload()).some((k) => k !== "username"))}
                        title="Check the credentials against the tracker without saving"
                    >
                        {isTesting ? "Testing..." : "Test Connection"}
                    </Button>
                    <Button variant="primary" type="submit" disabled={isTesting || isSaving}>
                        {isSaving ? "Testing & saving..." : "Save Credentials"}
                    </Button>
                </div>
            )}
        </form>
    );
}
