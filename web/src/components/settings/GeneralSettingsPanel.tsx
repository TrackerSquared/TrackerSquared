import { useState } from "react";
import { useSettings } from "../../context/SettingsContext";
import type { DashboardRangeOption, ThemeOption, TimeFormatOption, UnitSystemOption } from "../../types/settings";
import { bytesToString, formatTimestamp } from "../../utils/format";
import { RangePills, type RangePillOption } from "../common/RangePills";
import { Switch } from "../common/Switch";
import { SectionCard } from "../ui/SectionCard";
import { DataFreshnessSettings } from "./DataFreshnessSettings";
import { SettingRow, SettingRows } from "./SettingRow";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

const THEMES: RangePillOption<ThemeOption>[] = [
    { value: "system", label: "System", title: "Follow your device's setting" },
    { value: "light", label: "Light", title: "Always light" },
    { value: "dark", label: "Dark", title: "Always dark" },
];

const RANGES: RangePillOption<DashboardRangeOption>[] = [
    { value: "1d", label: "24h", title: "Past 24 hours" },
    { value: "1w", label: "7d", title: "Past 7 days" },
    { value: "1m", label: "30d", title: "Past 30 days" },
];

const UNITS: RangePillOption<UnitSystemOption>[] = [
    { value: "binary", label: "Binary", title: "KiB, MiB, GiB, TiB (1024)" },
    { value: "decimal", label: "Decimal", title: "KB, MB, GB, TB (1000)" },
];

const TIME_FORMATS: RangePillOption<TimeFormatOption>[] = [
    { value: "relative", label: "Relative", title: "e.g. 15m ago" },
    { value: "absolute", label: "Absolute", title: "Local date and time" },
];

// 2.5 TiB, so the two unit systems give visibly different numbers.
const SAMPLE_BYTES = 2.5 * 1024 ** 4;

// Display preferences are kept in this browser; data freshness is stored on
// the server (see DataFreshnessSettings).
export function GeneralSettingsPanel() {
    const { settings, updateSetting } = useSettings();
    const [sampleTime] = useState(() => new Date(Date.now() - 15 * 60 * 1000));

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="General" />

            <SectionCard title="Display" subtitle="Saved in this browser">
                <SettingRows>
                    <SettingRow label="Theme">
                        <RangePills presets={THEMES} value={settings.theme} onChange={(v) => updateSetting("theme", v)} />
                    </SettingRow>
                    <SettingRow label="Default dashboard range" help="The range the dashboard opens with.">
                        <RangePills
                            presets={RANGES}
                            value={settings.defaultDashboardRange}
                            onChange={(v) => updateSetting("defaultDashboardRange", v)}
                        />
                    </SettingRow>
                    <SettingRow
                        label="Units"
                        help="Binary uses KiB, GiB, TiB. Decimal uses KB, GB, TB."
                        preview={bytesToString(SAMPLE_BYTES, settings.unitSystem)}
                    >
                        <RangePills presets={UNITS} value={settings.unitSystem} onChange={(v) => updateSetting("unitSystem", v)} />
                    </SettingRow>
                    <SettingRow
                        label="Timestamps"
                        help="Hover a time to see it the other way."
                        preview={formatTimestamp(sampleTime, settings.timeFormat)}
                    >
                        <RangePills presets={TIME_FORMATS} value={settings.timeFormat} onChange={(v) => updateSetting("timeFormat", v)} />
                    </SettingRow>
                    <SettingRow
                        label="Count bonus points in buffer"
                        help="Adds the upload your bonus points can be exchanged for to your buffer, so spending them doesn't look like a drop."
                    >
                        <Switch
                            checked={settings.combineBonusAndBuffer}
                            onChange={(v) => updateSetting("combineBonusAndBuffer", v)}
                            aria-label="Count bonus points in buffer"
                        />
                    </SettingRow>
                </SettingRows>
            </SectionCard>

            <DataFreshnessSettings />
        </div>
    );
}
