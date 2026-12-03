import { updateCheckChanged } from "../../api/invalidation";
import { Switch } from "../common/Switch";
import { SettingRow, SettingRows } from "./SettingRow";
import { ServerSettingsCard } from "./ServerSettingsCard";
import { useServerSettingsDraft } from "./useServerSettingsDraft";

const KEYS = ["check_for_updates"] as const;

// Whether the server checks GitHub for new releases. Stored on the server and
// saved with the card's Save button.
export function UpdateSettings() {
    const form = useServerSettingsDraft(KEYS, updateCheckChanged);
    const { values, defaults } = form;

    return (
        <ServerSettingsCard title="Updates" form={form}>
            {values && (
                <SettingRows>
                    <SettingRow
                        label="Check for updates"
                        help={`Asks GitHub once a day whether a new release is out, and shows it under About. Turning this off stops the server contacting GitHub.${
                            defaults ? ` Default ${defaults.check_for_updates ? "on" : "off"}.` : ""
                        }`}
                    >
                        <Switch
                            checked={values.check_for_updates}
                            onChange={(v) => form.set("check_for_updates", v)}
                            disabled={form.saving}
                            aria-label="Check for updates"
                        />
                    </SettingRow>
                </SettingRows>
            )}
        </ServerSettingsCard>
    );
}
