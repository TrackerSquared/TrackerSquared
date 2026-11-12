import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { changePassword } from "../../api/auth";
import { getApiErrorMessage } from "../../api/client";
import { useNewPassword } from "../../hooks/useNewPassword";
import { formatDate } from "../../utils/format";
import { AuthField } from "../auth/AuthField";
import { NewPasswordFields } from "../auth/NewPasswordFields";
import { changePasswordErrorMessage } from "../auth/authErrors";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { SettingRow, SettingRows } from "./SettingRow";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

export function AccountSettingsPanel() {
    const me = useQuery(queries.auth.me());

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="Account" subtitle="How you sign in, and keys for tools that send data." />

            <SectionCard title="Profile">
                {me.isPending ? (
                    <SectionSkeleton />
                ) : me.isError ? (
                    <Alert tone="error">Couldn't load your account: {getApiErrorMessage(me.error)}</Alert>
                ) : (
                    <SettingRows>
                        <SettingRow label="Username">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{me.data.username}</span>
                        </SettingRow>
                        <SettingRow label="Created">
                            <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                                {formatDate(me.data.created_at)}
                            </span>
                        </SettingRow>
                    </SettingRows>
                )}
            </SectionCard>

            <SectionCard title="Password" subtitle="Changing it signs out every other browser and device.">
                <ChangePasswordForm username={me.data?.username ?? ""} />
            </SectionCard>

            <SectionCard title="API keys">
                <SectionEmpty message="Keys let userscripts and other tools send data without signing in. They're coming in the next update." />
            </SectionCard>
        </div>
    );
}

function ChangePasswordForm({ username }: { username: string }) {
    const [current, setCurrent] = useState("");
    const newPassword = useNewPassword();
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setResult(null);
        const problem = !current ? "Enter your current password." : newPassword.problem();
        if (problem) {
            setResult({ ok: false, message: problem });
            return;
        }
        setBusy(true);
        try {
            // The server sends a new session cookie for this browser, so
            // nothing else changes here.
            await changePassword(current, newPassword.password);
            setCurrent("");
            newPassword.reset();
            setResult({ ok: true, message: "Password changed. Every other browser and device has been signed out." });
        } catch (err) {
            setResult({ ok: false, message: changePasswordErrorMessage(err) });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4 max-w-md" noValidate>
            {/* Tells password managers which account the new password is for */}
            <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
            {result && (
                <Alert tone={result.ok ? "success" : "error"} onDismiss={() => setResult(null)}>
                    {result.message}
                </Alert>
            )}
            <AuthField id="current-password" label="Current password" value={current} onChange={setCurrent} autoComplete="current-password" />
            <NewPasswordFields value={newPassword} />
            <div className="flex justify-end">
                <Button variant="primary" type="submit" busy={busy}>
                    Change password
                </Button>
            </div>
        </form>
    );
}
