import { useState } from "react";
import { useSettings } from "../../context/SettingsContext";
import type { DashboardRangeOption, ModeOption, TimeFormatOption, UnitSystemOption } from "../../types/settings";
import { themeInfo } from "../../themes/themes";
import { bytesToString, formatTimestamp } from "../../utils/format";
import { RangePills, type RangePillOption } from "../common/RangePills";
import { Switch } from "../common/Switch";
import { SectionCard } from "../ui/SectionCard";
import { DataFreshnessSettings } from "./DataFreshnessSettings";
import { UpdateSettings } from "./UpdateSettings";
import { SettingRow, SettingRows } from "./SettingRow";
import { SettingsPanelHeader } from "./SettingsPanelHeader";
import { ThemePicker } from "./ThemePicker";
import { MetricColorPicker } from "./MetricColorPicker";

const MODES: RangePillOption<ModeOption>[] = [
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

// Display preferences are kept in this browser; data freshness and update
// checks are stored on the server (see DataFreshnessSettings, UpdateSettings).
export function GeneralSettingsPanel() {
    const { settings, updateSetting } = useSettings();
    const [sampleTime] = useState(() => new Date(Date.now() - 15 * 60 * 1000));
    const theme = themeInfo(settings.theme);

    return (
        <div className="space-y-6">
            <SettingsPanelHeader title="General" />

            <SectionCard title="Appearance" subtitle="Saved in this browser">
                <SettingRows>
                    <SettingRow
                        label="Mode"
                        help={theme.darkOnly ? `${theme.label} only comes in dark, so this applies to the other themes.` : undefined}
                    >
                        <RangePills
                            presets={MODES}
                            value={settings.mode}
                            onChange={(v) => updateSetting("mode", v)}
                            disabled={theme.darkOnly}
                        />
                    </SettingRow>
                    <div className="py-4 last:pb-0 space-y-3">
                        <div className="text-sm font-semibold text-fg">Theme</div>
                        <ThemePicker value={settings.theme} mode={settings.mode} onChange={(v) => updateSetting("theme", v)} />
                    </div>
                    <div className="py-4 last:pb-0 space-y-3">
                        <div>
                            <div className="text-sm font-semibold text-fg">Metric colours</div>
                            <p className="text-xs text-fg-muted mt-0.5">
                                Each metric's chart line, cards and chips, in every theme.
                            </p>
                        </div>
                        <MetricColorPicker
                            value={settings.metricColors}
                            theme={settings.theme}
                            onChange={(v) => updateSetting("metricColors", v)}
                        />
                    </div>
                </SettingRows>
            </SectionCard>

            <SectionCard title="Display" subtitle="Saved in this browser">
                <SettingRows>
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
                        help="Adds the upload your bonus points can be exchanged for to your buffer, at each tracker's buffer ratio, so spending them doesn't look like a drop."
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

            <UpdateSettings />
        </div>
    );
}
