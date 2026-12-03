import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { getApiErrorMessage } from "../../api/client";
import { updateCheckChanged } from "../../api/invalidation";
import { patchGeneralSettings } from "../../api/settings";
import { useToast } from "../../context/ToastContext";
import { Button } from "../../components/ui/Button";
import { SectionCard, SectionSkeleton } from "../../components/ui/SectionCard";
import { SettingRow, SettingRows } from "../../components/settings/SettingRow";

// The wizard's Settings card. For now just whether the server checks GitHub
// for new releases: a yes or no that shows the server's value and saves on
// click.
export function UpdateCheckChoice() {
    const queryClient = useQueryClient();
    const toast = useToast();
    const settingsQuery = useQuery(queries.settings.general());
    const enabled = settingsQuery.data?.check_for_updates;
    // The option being saved, shown as picked until the save finishes.
    const [saving, setSaving] = useState<boolean | null>(null);
    const picked = saving ?? enabled;

    const choose = async (value: boolean) => {
        if (saving !== null || !settingsQuery.data || value === enabled) return;
        setSaving(value);
        try {
            await patchGeneralSettings({ check_for_updates: value });
            queryClient.setQueryData(queries.settings.general().queryKey, { ...settingsQuery.data, check_for_updates: value });
            updateCheckChanged();
        } catch (err) {
            toast.error(`Not saved: ${getApiErrorMessage(err, "request failed")}`);
        } finally {
            setSaving(null);
        }
    };

    return (
        <SectionCard title="Settings">
            {settingsQuery.error && (
                <p className="text-xs text-danger-fg">{getApiErrorMessage(settingsQuery.error, "Couldn't load this setting.")}</p>
            )}
            {!settingsQuery.data && !settingsQuery.error && <SectionSkeleton />}
            {settingsQuery.data && (
                <SettingRows>
                    <SettingRow label="Updates" help="Checks GitHub once a day for updates.">
                        <div className="flex items-center gap-2" role="group" aria-label="Check for updates">
                            <Button
                                variant={picked === true ? "primary" : "secondary"}
                                size="sm"
                                aria-pressed={picked === true}
                                busy={saving === true}
                                onClick={() => choose(true)}
                            >
                                Check for updates
                            </Button>
                            <Button
                                variant={picked === false ? "primary" : "secondary"}
                                size="sm"
                                aria-pressed={picked === false}
                                busy={saving === false}
                                onClick={() => choose(false)}
                            >
                                Don't check
                            </Button>
                        </div>
                    </SettingRow>
                </SettingRows>
            )}
        </SectionCard>
    );
}
