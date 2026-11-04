import { useEffect, useState, type FocusEvent, type ReactNode } from "react";
import { getGeneralSettingDefaults, getGeneralSettings, patchGeneralSetting, resetGeneralSetting } from "../../api/settings";
import { getApiErrorMessage } from "../../api/client";
import { DurationInput } from "../common/DurationInput";
import type { GeneralSettings, GeneralSettingKey } from "../../types/settings";
import { formatCooldown } from "../../utils/binaryUnits";

type FieldState = { kind: "saving" | "saved" | "error"; message?: string };

// Settings that decide when a source counts as stale. They're stored on the
// server, so each field saves on its own when focus leaves it.
export function DataFreshnessSettings() {
    const [values, setValues] = useState<GeneralSettings | null>(null);
    // Only used to label defaults and hide Reset, so the panel still works without them.
    const [defaults, setDefaults] = useState<GeneralSettings | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [fieldState, setFieldState] = useState<Partial<Record<GeneralSettingKey, FieldState>>>({});
    // Unsaved edits; undefined means "unchanged". null is an invalid duration.
    const [warningDraft, setWarningDraft] = useState<number | null | undefined>(undefined);
    const [failureDraft, setFailureDraft] = useState<string | undefined>(undefined);
    // Bumped after a reset so the duration input remounts with the server value.
    const [resetCount, setResetCount] = useState(0);

    useEffect(() => {
        let isMounted = true;
        getGeneralSettings()
            .then((data) => isMounted && setValues(data))
            .catch((err) => isMounted && setLoadError(getApiErrorMessage(err, "Couldn't load these settings.")));
        getGeneralSettingDefaults()
            .then((data) => isMounted && setDefaults(data))
            .catch(() => {});
        return () => {
            isMounted = false;
        };
    }, []);

    // Clear "Saved" after a moment; errors stay until the next change.
    useEffect(() => {
        const savedKeys = (Object.keys(fieldState) as GeneralSettingKey[]).filter((k) => fieldState[k]?.kind === "saved");
        if (savedKeys.length === 0) return;
        const timer = setTimeout(() => {
            setFieldState((prev) => {
                const next = { ...prev };
                for (const k of savedKeys) if (next[k]?.kind === "saved") delete next[k];
                return next;
            });
        }, 2000);
        return () => clearTimeout(timer);
    }, [fieldState]);

    const setState = (key: GeneralSettingKey, state: FieldState | undefined) =>
        setFieldState((prev) => ({ ...prev, [key]: state }));

    const save = async (key: GeneralSettingKey, value: number) => {
        if (!values || values[key] === value) return;
        setState(key, { kind: "saving" });
        try {
            await patchGeneralSetting(key, value);
            setValues({ ...values, [key]: value });
            setState(key, { kind: "saved" });
        } catch (err) {
            // The server's 400 is just "bad value", without saying why.
            setState(key, { kind: "error", message: `Not saved: ${getApiErrorMessage(err, "request failed")}` });
        }
    };

    const reset = async (key: GeneralSettingKey) => {
        setState(key, { kind: "saving" });
        try {
            await resetGeneralSetting(key);
            setValues(await getGeneralSettings());
            if (key === "userscript_warning_time") {
                setWarningDraft(undefined);
                setResetCount((n) => n + 1);
            } else {
                setFailureDraft(undefined);
            }
            setState(key, { kind: "saved", message: "Reset to default" });
        } catch (err) {
            setState(key, { kind: "error", message: getApiErrorMessage(err, "Couldn't reset.") });
        }
    };

    // Fires when focus leaves the whole field, not when it moves between the
    // number box and the unit select inside it.
    const onLeaveField = (handler: () => void) => (e: FocusEvent<HTMLDivElement>) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) handler();
    };

    const saveWarningTime = () => {
        if (warningDraft === undefined) return;
        if (warningDraft === null) {
            setState("userscript_warning_time", { kind: "error", message: "Enter a number greater than 0." });
            return;
        }
        save("userscript_warning_time", warningDraft);
    };

    const saveFailureCount = () => {
        if (failureDraft === undefined) return;
        const n = Number(failureDraft);
        if (failureDraft.trim() === "" || !Number.isInteger(n)) {
            setState("failure_count_before_warning", { kind: "error", message: "Enter a whole number." });
            return;
        }
        save("failure_count_before_warning", n);
    };

    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
            <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">Data Freshness</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    When a source counts as stale. Stored on the server, so they apply on every device and are saved
                    as soon as you leave a field.
                </p>
            </div>

            {loadError && <p className="text-xs text-rose-600 dark:text-rose-400">{loadError}</p>}
            {!values && !loadError && <div className="h-24 bg-slate-100 dark:bg-slate-800/60 rounded-xl animate-pulse" />}

            {values && (
                <>
                    <SettingRow
                        label="Userscript stale after"
                        help="How long a userscript source can go without sending data before it's marked stale."
                        state={fieldState.userscript_warning_time}
                        isDefault={defaults ? values.userscript_warning_time === defaults.userscript_warning_time : undefined}
                        defaultLabel={defaults ? formatCooldown(defaults.userscript_warning_time) : undefined}
                        onReset={() => reset("userscript_warning_time")}
                    >
                        <div onBlur={onLeaveField(saveWarningTime)}>
                            <DurationInput
                                key={resetCount}
                                value={values.userscript_warning_time}
                                onChange={(seconds) => {
                                    setWarningDraft(seconds);
                                    setState("userscript_warning_time", undefined);
                                }}
                            />
                        </div>
                    </SettingRow>

                    <SettingRow
                        label="API/qui missed syncs before stale"
                        help={`An API or qui source is stale after this many of its sync intervals pass without data. For example, a source syncing every hour is stale after ${formatCooldown(
                            Math.max(0, values.failure_count_before_warning) * 3600
                        )}.`}
                        state={fieldState.failure_count_before_warning}
                        isDefault={defaults ? values.failure_count_before_warning === defaults.failure_count_before_warning : undefined}
                        defaultLabel={defaults ? String(defaults.failure_count_before_warning) : undefined}
                        onReset={() => reset("failure_count_before_warning")}
                    >
                        <div onBlur={onLeaveField(saveFailureCount)}>
                            <input
                                type="number"
                                step="1"
                                value={failureDraft ?? String(values.failure_count_before_warning)}
                                onChange={(e) => {
                                    setFailureDraft(e.target.value);
                                    setState("failure_count_before_warning", undefined);
                                }}
                                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                                className="w-20 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                        </div>
                    </SettingRow>
                </>
            )}
        </div>
    );
}

interface SettingRowProps {
    label: string;
    help: string;
    state?: FieldState;
    // Undefined when the defaults couldn't be loaded; Reset is then always offered.
    isDefault?: boolean;
    defaultLabel?: string;
    onReset: () => void;
    children: ReactNode;
}

function SettingRow({ label, help, state, isDefault, defaultLabel, onReset, children }: SettingRowProps) {
    return (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
            <div className="min-w-0 sm:max-w-md">
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{help}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
                {children}
                <span className="w-24 text-[11px] font-semibold">
                    {state?.kind === "saving" && <span className="text-slate-400">Saving...</span>}
                    {state?.kind === "saved" && (
                        <span className="text-emerald-600 dark:text-emerald-400">{state.message ?? "Saved"}</span>
                    )}
                    {!state && isDefault && <span className="text-slate-400 dark:text-slate-500 font-medium">Default</span>}
                </span>
                {isDefault !== true && (
                    <button
                        type="button"
                        onClick={onReset}
                        disabled={state?.kind === "saving"}
                        className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        title="Go back to the server's default"
                    >
                        Reset{defaultLabel ? ` (default: ${defaultLabel})` : ""}
                    </button>
                )}
            </div>
            {state?.kind === "error" && (
                <p className="sm:basis-full text-[11px] font-semibold text-rose-600 dark:text-rose-400">{state.message}</p>
            )}
        </div>
    );
}
