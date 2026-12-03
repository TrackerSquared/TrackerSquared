import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { getApiErrorMessage } from "../../api/client";
import { patchGeneralSettings, resetGeneralSetting } from "../../api/settings";
import type { GeneralSettings, GeneralSettingKey } from "../../types/settings";
import { useToast } from "../../context/ToastContext";

export interface ServerSettingsDraft<K extends GeneralSettingKey> {
    // The saved values with any unsaved edits on top; undefined while loading.
    values: Pick<GeneralSettings, K> | undefined;
    // The server's defaults; undefined while loading or if they failed to load.
    defaults: GeneralSettings | undefined;
    loadError: string | null;
    set: <T extends K>(key: T, value: GeneralSettings[T]) => void;
    // Whether any value differs from what's saved.
    dirty: boolean;
    // Whether any value (edits included) differs from its default.
    canReset: boolean;
    resetToDefaults: () => void;
    save: () => Promise<void>;
    saving: boolean;
}

// Edits to a group of server settings, held until Save. "Reset to defaults"
// is staged the same way; saving it clears the stored values (DELETE) rather
// than storing the default, so they keep following the server's default.
export function useServerSettingsDraft<K extends GeneralSettingKey>(
    keys: readonly K[],
    onSaved?: () => void
): ServerSettingsDraft<K> {
    const queryClient = useQueryClient();
    const settingsQuery = useQuery(queries.settings.general());
    const saved = settingsQuery.data;
    const { data: defaults } = useQuery(queries.settings.generalDefaults());
    const loadError = settingsQuery.error ? getApiErrorMessage(settingsQuery.error, "Couldn't load these settings.") : null;

    const [draft, setDraft] = useState<Partial<GeneralSettings>>({});
    // Keys whose draft came from "Reset to defaults" and hasn't been edited since.
    const [resetKeys, setResetKeys] = useState<ReadonlySet<K>>(new Set());
    const [saving, setSaving] = useState(false);
    const toast = useToast();

    const valueOf = <T extends K>(key: T): GeneralSettings[T] | undefined =>
        key in draft ? (draft[key] as GeneralSettings[T]) : saved?.[key];

    const values = saved
        ? (Object.fromEntries(keys.map((k) => [k, valueOf(k)])) as Pick<GeneralSettings, K>)
        : undefined;
    const changed = saved ? keys.filter((k) => k in draft && draft[k] !== saved[k]) : [];

    const set = <T extends K>(key: T, value: GeneralSettings[T]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
        setResetKeys((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
        });
    };

    const resetToDefaults = () => {
        if (!defaults || !saved) return;
        setDraft(Object.fromEntries(keys.map((k) => [k, defaults[k]])));
        setResetKeys(new Set(keys.filter((k) => saved[k] !== defaults[k])));
    };

    const save = async () => {
        if (!saved || changed.length === 0) return;
        const toReset = changed.filter((k) => resetKeys.has(k));
        const toPatch = Object.fromEntries(changed.filter((k) => !resetKeys.has(k)).map((k) => [k, draft[k]]));
        setSaving(true);
        try {
            if (Object.keys(toPatch).length > 0) await patchGeneralSettings(toPatch);
            for (const k of toReset) await resetGeneralSetting(k);
            // Show the new values straight away; the refetch below confirms them.
            queryClient.setQueryData(queries.settings.general().queryKey, { ...saved, ...draft });
            setDraft({});
            setResetKeys(new Set());
            onSaved?.();
        } catch (err) {
            // The edits stay, so Save can be tried again.
            toast.error(`Not saved: ${getApiErrorMessage(err, "request failed")}`);
        } finally {
            setSaving(false);
            // Part of a failed save may have gone through, so read back what stuck.
            queryClient.invalidateQueries({ queryKey: queries.settings.general().queryKey });
        }
    };

    return {
        values,
        defaults,
        loadError,
        set,
        dirty: changed.length > 0,
        canReset: !!defaults && !!values && keys.some((k) => values[k] !== defaults[k]),
        resetToDefaults,
        save,
        saving,
    };
}
