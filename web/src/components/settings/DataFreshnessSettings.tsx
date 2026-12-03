import { formatLength } from "../../utils/duration";
import { DurationPills, type DurationPreset } from "../common/DurationPills";
import { NumberStepper } from "../common/NumberStepper";
import { SettingRow, SettingRows } from "./SettingRow";
import { ServerSettingsCard } from "./ServerSettingsCard";
import { useServerSettingsDraft } from "./useServerSettingsDraft";

const KEYS = ["userscript_warning_time", "failure_count_before_warning"] as const;

const STALE_PRESETS: DurationPreset[] = [
    { seconds: 12 * 3600, label: "12h", title: "12 hours" },
    { seconds: 86400, label: "1d", title: "1 day" },
    { seconds: 2 * 86400, label: "2d", title: "2 days" },
    { seconds: 7 * 86400, label: "1w", title: "1 week" },
];

// Settings that decide when a source counts as stale. Stored on the server and
// saved together with the card's Save button.
export function DataFreshnessSettings() {
    const form = useServerSettingsDraft(KEYS);
    const { values, defaults } = form;

    return (
        <ServerSettingsCard title="Data freshness" subtitle="When a source counts as stale. Saved on the server." form={form}>
            {values && (
                <SettingRows>
                    <SettingRow
                        label="Userscript stale after"
                        help={`How long a userscript can go without sending data.${
                            defaults ? ` Default ${formatLength(defaults.userscript_warning_time)}.` : ""
                        }`}
                    >
                        <DurationPills
                            value={values.userscript_warning_time}
                            onChange={(v) => form.set("userscript_warning_time", v)}
                            presets={STALE_PRESETS}
                            disabled={form.saving}
                        />
                    </SettingRow>

                    <SettingRow
                        label="Missed syncs before API and qui go stale"
                        help={`${
                            values.failure_count_before_warning === 0
                                ? "At 0, a source counts as stale as soon as it has synced."
                                : `A source syncing hourly would be stale after ${formatLength(values.failure_count_before_warning * 3600)}.`
                        }${defaults ? ` Default ${defaults.failure_count_before_warning}.` : ""}`}
                    >
                        <NumberStepper
                            value={values.failure_count_before_warning}
                            onChange={(v) => form.set("failure_count_before_warning", v)}
                            disabled={form.saving}
                            aria-label="Missed syncs before stale"
                        />
                    </SettingRow>
                </SettingRows>
            )}
        </ServerSettingsCard>
    );
}
