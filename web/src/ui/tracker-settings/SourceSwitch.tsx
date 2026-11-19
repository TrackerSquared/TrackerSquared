import { useState } from "react";
import { disableSource, enableSource } from "../../api/sources";
import type { DataSource, Source } from "../../types/tracker";
import { SOURCE_LABELS } from "../../utils/sources";
import { Switch } from "../../components/common/Switch";

// New sources start hourly; the frequency is tuned in the source's settings.
const DEFAULT_FREQUENCY_SECONDS = 3600;

interface SourceSwitchProps {
    trackerSlug: string;
    name: DataSource;
    // Shown beside the switch. Without it the switch stands alone, with the
    // same text as a tooltip.
    label?: string;
    // Null when the source isn't enabled.
    source: Source | null;
    onChanged: () => Promise<void> | void;
    size?: "sm" | "md";
}

// An on/off switch for one source, enabling it at the default frequency.
export function SourceSwitch({ trackerSlug, name, label, source, onChanged, size = "md" }: SourceSwitchProps) {
    const [busy, setBusy] = useState(false);
    const enabled = source !== null;
    const description = `${label ?? `${SOURCE_LABELS[name]} sync`}: ${enabled ? "on" : "off"}`;

    const toggle = async () => {
        setBusy(true);
        try {
            if (enabled) await disableSource(trackerSlug, name);
            else await enableSource(trackerSlug, name, DEFAULT_FREQUENCY_SECONDS);
        } catch (err) {
            console.error(`Failed to ${enabled ? "disable" : "enable"} ${name}`, err);
        } finally {
            setBusy(false);
            await onChanged();
        }
    };

    return (
        <Switch
            checked={enabled}
            onChange={toggle}
            label={label}
            aria-label={description}
            title={description}
            disabled={busy}
            size={size}
        />
    );
}
