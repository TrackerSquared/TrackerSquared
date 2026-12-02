import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { queryKeys } from "../../api/queryKeys";
import { getApiErrorMessage } from "../../api/client";
import { getGeneralSettings, patchGeneralSetting, resetGeneralSetting } from "../../api/settings";
import { Switch } from "../common/Switch";
import { SectionCard, SectionSkeleton } from "../ui/SectionCard";
import { SettingRows } from "./SettingRow";
import { ServerSettingRow, type FieldState } from "./ServerSettingRow";

const KEY = "check_for_updates";

// Whether the server checks GitHub for new releases. Stored on the server, so
// it saves as soon as it's switched.
export function UpdateSettings() {
    const queryClient = useQueryClient();
    const settingsQuery = useQuery(queries.settings.general());
    const values = settingsQuery.data;
    const loadError = settingsQuery.error ? getApiErrorMessage(settingsQuery.error, "Couldn't load this setting.") : null;
    const { data: defaults } = useQuery(queries.settings.generalDefaults());
    const [state, setState] = useState<FieldState | undefined>(undefined);

    // Clear "Saved" after a moment; errors stay until the next change.
    useEffect(() => {
        if (state?.kind !== "saved") return;
        const timer = setTimeout(() => setState(undefined), 2000);
        return () => clearTimeout(timer);
    }, [state]);

    // The version and changelog both come from the update check, so ask again.
    const refreshVersion = () => {
        queryClient.invalidateQueries({ queryKey: queryKeys.system.version() });
        queryClient.invalidateQueries({ queryKey: queryKeys.system.changelog() });
    };

    const save = async (value: boolean) => {
        if (!values) return;
        setState({ kind: "saving" });
        try {
            await patchGeneralSetting(KEY, value);
            queryClient.setQueryData(queries.settings.general().queryKey, { ...values, [KEY]: value });
            setState({ kind: "saved" });
            refreshVersion();
        } catch (err) {
            setState({ kind: "error", message: `Not saved: ${getApiErrorMessage(err, "request failed")}` });
        }
    };

    const reset = async () => {
        setState({ kind: "saving" });
        try {
            await resetGeneralSetting(KEY);
            queryClient.setQueryData(queries.settings.general().queryKey, await getGeneralSettings());
            setState({ kind: "saved", message: "Reset to default" });
            refreshVersion();
        } catch (err) {
            setState({ kind: "error", message: getApiErrorMessage(err, "Couldn't reset.") });
        }
    };

    return (
        <SectionCard title="Updates" subtitle="Saved on the server.">
            {loadError && <p className="text-xs text-danger-fg">{loadError}</p>}
            {!values && !loadError && <SectionSkeleton />}

            {values && (
                <SettingRows>
                    <ServerSettingRow
                        label="Check for updates"
                        help="Asks GitHub once a day whether a new release is out, and shows it under About. Turning this off stops the server contacting GitHub."
                        state={state}
                        isDefault={defaults ? values[KEY] === defaults[KEY] : undefined}
                        defaultLabel={defaults ? (defaults[KEY] ? "on" : "off") : undefined}
                        onReset={reset}
                    >
                        <Switch
                            checked={values[KEY]}
                            onChange={save}
                            disabled={state?.kind === "saving"}
                            aria-label="Check for updates"
                        />
                    </ServerSettingRow>
                </SettingRows>
            )}
        </SectionCard>
    );
}
