import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { getApiErrorMessage } from "../../api/client";
import { useLogout } from "../../hooks/useLogout";
import { formatDate } from "../../utils/format";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { SectionCard, SectionEmpty, SectionSkeleton } from "../ui/SectionCard";
import { ChangePasswordModal } from "./ChangePasswordModal";
import { SettingRow, SettingRows } from "./SettingRow";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

export function AccountSettingsPanel() {
    const me = useQuery(queries.auth.me());
    const { logOut, busy: signingOut } = useLogout();
    const [changingPassword, setChangingPassword] = useState(false);

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="Account" subtitle="How you sign in, and keys for tools that send data." />

            <SectionCard
                title="Sign-in"
                actions={
                    <Button size="sm" onClick={logOut} busy={signingOut}>
                        Sign out
                    </Button>
                }
            >
                {me.isPending ? (
                    <SectionSkeleton />
                ) : me.isError ? (
                    <Alert tone="error">Couldn't load your account: {getApiErrorMessage(me.error)}</Alert>
                ) : (
                    <>
                        <SettingRows>
                            <SettingRow label="Username" help={`Created ${formatDate(me.data.created_at)}`}>
                                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{me.data.username}</span>
                            </SettingRow>
                            <SettingRow label="Password" help="Changing it signs out every other browser and device.">
                                <Button size="sm" onClick={() => setChangingPassword(true)}>
                                    Change password
                                </Button>
                            </SettingRow>
                        </SettingRows>
                        <ChangePasswordModal isOpen={changingPassword} onClose={() => setChangingPassword(false)} username={me.data.username} />
                    </>
                )}
            </SectionCard>

            <SectionCard title="API keys">
                <SectionEmpty message="Keys let userscripts and other tools send data without signing in. Coming soon." />
            </SectionCard>
        </div>
    );
}
