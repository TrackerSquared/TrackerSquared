import { queries } from "../../api/queries";
import { useEffect, useState, type FocusEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getGeneralSettings, patchGeneralSetting, resetGeneralSetting } from "../../api/settings";
import { getApiErrorMessage } from "../../api/client";
import { DurationInput } from "../common/DurationInput";
import type { GeneralSettings, GeneralSettingKey } from "../../types/settings";
import { formatCooldown } from "../../utils/binaryUnits";
import { SectionCard, SectionSkeleton } from "../ui/SectionCard";
import { SettingRow, SettingRows } from "./SettingRow";
import { inputClass } from "../ui/formStyles";

type FieldState = { kind: "saving" | "saved" | "error"; message?: string };

// Settings that decide when a source counts as stale. They're stored on the
// server, so each field saves on its own when focus leaves it.
export function DataFreshnessSettings() {
    const queryClient = useQueryClient();
    const settingsQuery = useQuery(queries.settings.general());
    const values = settingsQuery.data;
    const setValues = (next: GeneralSettings) => queryClient.setQueryData(queries.settings.general().queryKey, next);
    const loadError = settingsQuery.error ? getApiErrorMessage(settingsQuery.error, "Couldn't load these settings.") : null;
    // Only used to label defaults and hide Reset, so the panel still works without them.
    const { data: defaults } = useQuery(queries.settings.generalDefaults());
    const [fieldState, setFieldState] = useState<Partial<Record<GeneralSettingKey, FieldState>>>({});
    // Unsaved edits; undefined means "unchanged". null is an invalid duration.
    const [warningDraft, setWarningDraft] = useState<number | null | undefined>(undefined);
    const [failureDraft, setFailureDraft] = useState<string | undefined>(undefined);
    // Bumped after a reset so the duration input remounts with the server value.
    const [resetCount, setResetCount] = useState(0);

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
        <SectionCard title="Data freshness" subtitle="When a source counts as stale. Saved on the server when you leave a field.">
            {loadError && <p className="text-xs text-rose-600 dark:text-rose-400">{loadError}</p>}
            {!values && !loadError && <SectionSkeleton />}

            {values && (
                <SettingRows>
                    <FreshnessRow
                        label="Userscript stale after"
                        help="How long a userscript can go without sending data."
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
                    </FreshnessRow>

                    <FreshnessRow
                        label="Missed syncs before API and qui go stale"
                        help={`How many syncs can be missed. A source syncing hourly would be stale after ${formatCooldown(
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
                                className={`${inputClass("sm")} w-20`}
                            />
                        </div>
                    </FreshnessRow>
                </SettingRows>
            )}
        </SectionCard>
    );
}

interface FreshnessRowProps {
    label: string;
    help: string;
    state?: FieldState;
    // Undefined when the defaults couldn't be loaded; Reset is then always offered.
    isDefault?: boolean;
    defaultLabel?: string;
    onReset: () => void;
    children: ReactNode;
}

// A SettingRow with its save state and a Reset link.
function FreshnessRow({ label, help, state, isDefault, defaultLabel, onReset, children }: FreshnessRowProps) {
    return (
        <SettingRow
            label={label}
            help={help}
            error={state?.kind === "error" ? state.message : undefined}
            status={
                <span className="flex items-center gap-3 text-[11px] font-semibold">
                    {state?.kind === "saving" && <span className="text-slate-400">Saving...</span>}
                    {state?.kind === "saved" && <span className="text-emerald-600 dark:text-emerald-400">{state.message ?? "Saved"}</span>}
                    {!state && isDefault && <span className="text-slate-400 dark:text-slate-500 font-medium">Default</span>}
                    {isDefault !== true && (
                        <button
                            type="button"
                            onClick={onReset}
                            disabled={state?.kind === "saving"}
                            className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            title="Go back to the server's default"
                        >
                            Reset{defaultLabel ? ` to ${defaultLabel}` : ""}
                        </button>
                    )}
                </span>
            }
        >
            {children}
        </SettingRow>
    );
}
