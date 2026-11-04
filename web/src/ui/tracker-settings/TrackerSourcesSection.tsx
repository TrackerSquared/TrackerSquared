import { useCallback, useEffect, useState } from "react";
import { getSources } from "../../api/sources";
import { getApiErrorMessage } from "../../api/client";
import type { DataSource, Source, Tracker } from "../../types/tracker";
import { DATA_SOURCES } from "../../utils/sources";
import { supportsApiSync } from "../../utils/definitions";
import { useUserscripts } from "../../hooks/useUserscripts";
import { SourceToggle } from "./SourceToggle";
import { alertClass } from "./formStyles";

interface TrackerSourcesSectionProps {
    tracker: Tracker;
    onSaved: () => void;
}

// Enable and frequency controls for each source, for the edit drawer.
export function TrackerSourcesSection({ tracker, onSaved }: TrackerSourcesSectionProps) {
    const [sources, setSources] = useState<Source[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const { hasUserscript, isLoading: scriptsLoading } = useUserscripts();

    const refresh = useCallback(async () => {
        try {
            setSources(await getSources(tracker.id, true));
        } catch (err) {
            setLoadError(getApiErrorMessage(err, "Failed to load sources."));
        }
    }, [tracker.id]);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        refresh();
    }, [refresh]);

    // API needs a definition with API steps; the userscript needs a script for this tracker.
    const isSupported = (name: DataSource): boolean => {
        if (name === "api") return supportsApiSync(tracker.definition);
        if (name === "userscript") return hasUserscript(tracker.slug);
        return true;
    };

    if (loadError) return <div className={alertClass("error")}>{loadError}</div>;
    // Wait for the userscript list too, so its card doesn't pop in afterwards.
    if (!sources || scriptsLoading) {
        return (
            <div className="space-y-3 animate-pulse">
                {DATA_SOURCES.map((s) => (
                    <div key={s} className="h-20 bg-slate-100 dark:bg-slate-800/60 rounded-xl" />
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {!tracker.is_active && (
                <div className={alertClass("warning")}>
                    This tracker is paused, so its sources won't sync until it's made active.
                </div>
            )}
            {DATA_SOURCES.map((name) => {
                const source = sources.find((s) => s.source === name) ?? null;
                // Hide sources the tracker can't use, unless one is already on, so it can still be turned off.
                if (!source && !isSupported(name)) return null;
                return (
                    <SourceToggle
                        key={name}
                        trackerId={tracker.id}
                        name={name}
                        source={source}
                        canSyncNow={tracker.is_active}
                        onChanged={async () => {
                            await refresh();
                            onSaved();
                        }}
                    />
                );
            })}
        </div>
    );
}
