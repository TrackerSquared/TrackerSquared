import { useState } from "react";
import {
    describeSyncError,
    disableSource,
    enableSource,
    SERVER_SYNCED_SOURCES,
    syncSource,
    updateSourceFrequency,
} from "../../api/sources";
import { getApiErrorMessage } from "../../api/client";
import { DurationInput } from "../../components/common/DurationInput";
import { SourceStatusBadge } from "../../components/tracker/SourceStatusBadge";
import type { DataSource, Source } from "../../types/tracker";
import { SOURCE_LABELS } from "../../utils/sources";
import { SECONDARY_BUTTON_CLASS, alertClass } from "./formStyles";
import { IntegrationLogo } from "../../components/ui/IntegrationLogo";

// New sources start syncing hourly; the frequency can be changed straight after.
const DEFAULT_FREQUENCY_SECONDS = 3600;

const SOURCE_DESCRIPTIONS: Record<DataSource, string> = {
    api: "The server signs in to the tracker and reads your stats on a schedule.",
    qui: "Reads this tracker's torrents from your qBittorrent client through qui.",
    userscript: "A browser userscript sends your stats while you browse the tracker.",
};

function SourceIcon({ name, enabled }: { name: DataSource; enabled: boolean }) {
    // qui has its own logo; it's greyed out while the source is off.
    if (name === "qui") return <IntegrationLogo name="qui" size="tile" muted={!enabled} />;
    const tone = enabled
        ? "bg-blue-600 text-white shadow-xs"
        : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400";
    return (
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${tone}`}>
            {name === "api" && (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 14.25h13.5m-13.5 0a3 3 0 0 1-3-3m3 3a3 3 0 1 0 0 6h13.5a3 3 0 1 0 0-6m-16.5-3a3 3 0 0 1 3-3h13.5a3 3 0 0 1 3 3m-19.5 0a4.5 4.5 0 0 1 .9-2.7L5.737 5.1a3.375 3.375 0 0 1 2.7-1.35h7.126c1.062 0 2.062.5 2.7 1.35l2.587 3.45a4.5 4.5 0 0 1 .9 2.7m0 0a3 3 0 0 1-3 3m0 3h.008v.008h-.008v-.008Zm0-6h.008v.008h-.008v-.008Zm-3 6h.008v.008h-.008v-.008Zm0-6h.008v.008h-.008v-.008Z" />
                </svg>
            )}
            {name === "userscript" && (
                <svg className="w-4.5 h-4.5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
                </svg>
            )}
        </div>
    );
}

interface SourceToggleProps {
    trackerId: number;
    name: DataSource;
    // Null when the source isn't enabled.
    source: Source | null;
    onChanged: () => Promise<void> | void;
    // The server won't sync an inactive tracker, so the wizard turns this off,
    // along with the status details that only matter once it's running.
    canSyncNow?: boolean;
    description?: string;
}

// One source: enable switch, then its frequency when enabled.
export function SourceToggle({
    trackerId,
    name,
    source,
    onChanged,
    canSyncNow = true,
    description,
}: SourceToggleProps) {
    const [busy, setBusy] = useState<"toggle" | "frequency" | "sync" | null>(null);
    const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
    // An unsaved frequency edit, in seconds (null while the input is invalid),
    // tied to the saved value it was made against. Once the server value changes,
    // e.g. after saving or re-enabling, the old edit no longer applies.
    const [draft, setDraft] = useState<{ base: number; value: number | null } | null>(null);

    const enabled = source !== null;
    const isPolled = SERVER_SYNCED_SOURCES.includes(name);
    const draftFrequency = enabled && draft?.base === source.frequency ? draft.value : undefined;
    const frequencyChanged = draftFrequency != null && draftFrequency !== source?.frequency;

    const run = async (kind: "toggle" | "frequency" | "sync", action: () => Promise<void>, success?: string) => {
        setBusy(kind);
        setMessage(null);
        try {
            await action();
            if (success) setMessage({ kind: "success", text: success });
        } catch (err) {
            const text = kind === "sync" ? `Sync failed: ${describeSyncError(err)}` : getApiErrorMessage(err, "Request failed.");
            setMessage({ kind: "error", text });
        } finally {
            setBusy(null);
            await onChanged();
        }
    };

    const handleToggle = () =>
        run("toggle", () =>
            enabled ? disableSource(trackerId, name) : enableSource(trackerId, name, DEFAULT_FREQUENCY_SECONDS)
        );

    const handleSaveFrequency = () => {
        if (draftFrequency == null) return;
        return run("frequency", () => updateSourceFrequency(trackerId, name, draftFrequency), "Frequency saved.");
    };

    return (
        <div
            className={`rounded-xl border transition-colors ${
                enabled
                    ? "border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
            }`}
        >
            <div className="flex items-start gap-3 p-4">
                <SourceIcon name={name} enabled={enabled} />
                <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{SOURCE_LABELS[name]} sync</span>
                        {source && canSyncNow && <SourceStatusBadge status={source.status} />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {description ?? SOURCE_DESCRIPTIONS[name]}
                    </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-1" title={enabled ? "Disable" : "Enable"}>
                    <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={enabled}
                        disabled={busy !== null}
                        onChange={handleToggle}
                        aria-label={`${enabled ? "Disable" : "Enable"} ${SOURCE_LABELS[name]} sync`}
                    />
                    <span className="w-10 h-6 bg-slate-200 dark:bg-slate-700 peer-checked:bg-blue-600 peer-disabled:opacity-50 rounded-full transition-colors duration-200" />
                    <span className="absolute left-1 top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200 peer-checked:translate-x-4" />
                </label>
            </div>

            {enabled && (
                <div className="px-4 pb-4 space-y-3">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="space-y-1">
                            <label htmlFor={`freq-${name}`} className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                                {isPolled ? "Sync every" : "Cooldown between scrapes"}
                            </label>
                            <div className="flex items-center gap-2">
                                <DurationInput
                                    // Remount with the saved value after a reload from the server.
                                    key={source.frequency}
                                    id={`freq-${name}`}
                                    value={source.frequency}
                                    onChange={(value) => setDraft({ base: source.frequency, value })}
                                    disabled={busy !== null}
                                />
                                {frequencyChanged && (
                                    <button type="button" onClick={handleSaveFrequency} disabled={busy !== null} className={SECONDARY_BUTTON_CLASS}>
                                        {busy === "frequency" ? "Saving..." : "Save"}
                                    </button>
                                )}
                            </div>
                            {name === "userscript" && (
                                <p className="text-[10px] text-slate-400 dark:text-slate-500 max-w-xs">
                                    The minimum time between data points. The userscript doesn't read this yet; it
                                    still follows its own cooldown setting.
                                </p>
                            )}
                        </div>

                        {canSyncNow && isPolled && (
                            <button
                                type="button"
                                onClick={() => run("sync", () => syncSource(trackerId, name), "Synced.")}
                                disabled={busy !== null}
                                className={SECONDARY_BUTTON_CLASS}
                            >
                                {busy === "sync" ? "Syncing..." : "Sync now"}
                            </button>
                        )}
                    </div>

                    {message && <div className={alertClass(message.kind)}>{message.text}</div>}
                </div>
            )}

            {!enabled && message && <div className={`mx-4 mb-4 ${alertClass(message.kind)}`}>{message.text}</div>}
        </div>
    );
}
