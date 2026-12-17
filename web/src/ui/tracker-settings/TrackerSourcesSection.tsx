import { useImperativeHandle, useRef, type Ref } from "react";
import { useTrackerSources } from "../../hooks/useTrackerSources";
import { getApiErrorMessage } from "../../api/client";
import type { DataSource, Tracker } from "../../types/tracker";
import { DATA_SOURCES } from "../../utils/sources";
import { supportsApiSync } from "../../utils/definitions";
import { useUserscripts } from "../../hooks/useUserscripts";
import { useIntegrations } from "../../hooks/useIntegrations";
import { SourceToggle, type SourceToggleHandle } from "./SourceToggle";
import { Alert } from "../../components/ui/Alert";

// Lets the edit drawer's footer save frequency edits.
export interface TrackerSourcesSectionHandle {
    // Resolves true when every source saved (or had nothing to save), stopping
    // at the first that fails; each shows its own error.
    save: () => Promise<boolean>;
}

interface TrackerSourcesSectionProps {
    tracker: Tracker;
    onSaved: () => void;
    ref?: Ref<TrackerSourcesSectionHandle>;
}

// Enable and frequency controls for each source, for the edit drawer.
export function TrackerSourcesSection({ tracker, onSaved, ref }: TrackerSourcesSectionProps) {
    const toggles = useRef<Partial<Record<DataSource, SourceToggleHandle | null>>>({});
    useImperativeHandle(ref, () => ({
        save: async () => {
            for (const toggle of Object.values(toggles.current)) {
                if (toggle && !(await toggle.save())) return false;
            }
            return true;
        },
    }));

    const sourcesQuery = useTrackerSources(tracker.slug);
    const sources = sourcesQuery.data;
    const loadError = sourcesQuery.error ? getApiErrorMessage(sourcesQuery.error, "Failed to load sources.") : null;
    const { hasUserscript, isLoading: scriptsLoading } = useUserscripts();
    const integrations = useIntegrations();

    // API needs a definition with API steps; the userscript needs a script for
    // this tracker; qui needs qui connected (a failed check counts as connected).
    const isSupported = (name: DataSource): boolean => {
        if (name === "api") return supportsApiSync(tracker.definition);
        if (name === "userscript") return hasUserscript(tracker.slug);
        return integrations.qui !== false;
    };

    if (loadError && !sources) return <Alert tone="error">{loadError}</Alert>;
    // Wait for the userscript list too, so its card doesn't pop in afterwards.
    if (!sources || scriptsLoading) {
        return (
            <div className="space-y-3 animate-skeleton">
                {DATA_SOURCES.map((s) => (
                    <div key={s} className="h-20 bg-muted rounded-xl" />
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {!tracker.is_active && (
                <Alert tone="warning">
                    This tracker is paused, so its sources won't sync until it's made active.
                </Alert>
            )}
            {DATA_SOURCES.map((name) => {
                const source = sources.find((s) => s.source === name) ?? null;
                // Hide sources the tracker can't use, unless one is already on, so it can still be turned off.
                if (!source && !isSupported(name)) return null;
                return (
                    <SourceToggle
                        key={name}
                        ref={(handle) => {
                            toggles.current[name] = handle;
                        }}
                        trackerSlug={tracker.slug}
                        name={name}
                        source={source}
                        canSyncNow={tracker.is_active}
                        onChanged={async () => {
                            // The change cleared the cached sources; wait for the reload.
                            await sourcesQuery.refetch();
                            onSaved();
                        }}
                    />
                );
            })}
        </div>
    );
}
