import { TrackerSelect } from "../../components/common/TrackerSelect";
import type { Definition } from "../../types/tracker";
import { HELP_CLASS, INPUT_CLASS, LABEL_CLASS } from "../../components/ui/formStyles";
import type { TrackerDetailsValue } from "./trackerDetails";
import { apiReadsJoinDate } from "../../utils/definitions";

interface TrackerDetailsFieldsProps {
    value: TrackerDetailsValue;
    onChange: (next: TrackerDetailsValue) => void;
    definitions: Definition[];
    // The wizard offers "fill in automatically" when the definition's API reads
    // the join date; editing a tracker that already has a date doesn't need it.
    allowAutoJoinDate?: boolean;
    // Definition slugs to leave out of the tracker picker (types already added).
    excludeDefinitionSlugs?: string[];
    // Once a tracker exists its definition (and so its slug) is fixed, so the
    // picker is shown read-only.
    lockDefinition?: boolean;
    // Why it's locked, shown under the picker.
    lockedHelp?: string;
    // The add wizard always enables the tracker when it finishes, so it hides this.
    showActive?: boolean;
    activeLabel?: string;
    disabled?: boolean;
}

// The tracker's identity fields, shared by the add wizard and the edit drawer.
export function TrackerDetailsFields({
    value,
    onChange,
    definitions,
    allowAutoJoinDate = false,
    excludeDefinitionSlugs = [],
    lockDefinition = false,
    lockedHelp = "A tracker's type can't be changed once it's added.",
    showActive = true,
    activeLabel = "Enabled",
    disabled = false,
}: TrackerDetailsFieldsProps) {
    const selectedDef = definitions.find((d) => d.slug === value.definitionSlug);
    const set = (patch: Partial<TrackerDetailsValue>) => onChange({ ...value, ...patch });
    const canAutoJoinDate = allowAutoJoinDate && apiReadsJoinDate(selectedDef);

    const handleDefinitionChange = (slug: string) => {
        const next = definitions.find((d) => d.slug === slug);
        if (!next) return;
        // Keep a custom name, but follow the definition if the name was its default.
        const keepName = value.name && value.name !== selectedDef?.name;
        // Tick "fill in automatically" only where the new definition's API can.
        const auto = allowAutoJoinDate && apiReadsJoinDate(next);
        set({
            definitionSlug: slug,
            name: keepName ? value.name : next.name,
            url: next.default_urls?.[0] ?? value.url,
            autoJoinDate: auto,
            joinDate: auto ? "" : value.joinDate,
        });
    };

    return (
        <div className="space-y-5">
            <div className={`grid grid-cols-1 gap-4 ${showActive ? "sm:grid-cols-[auto_1fr_1fr]" : "sm:grid-cols-2"}`}>
                {showActive && (
                <div className="space-y-1.5">
                    <span id="tracker-active-label" className={LABEL_CLASS}>{activeLabel}</span>
                    {/* Same height as the inputs beside it, so the switch lines up with them */}
                    <div className="h-[2.375rem] flex items-center">
                        <button
                            type="button"
                            role="switch"
                            aria-checked={value.isActive}
                            aria-labelledby="tracker-active-label"
                            disabled={disabled}
                            onClick={() => set({ isActive: !value.isActive })}
                            title={value.isActive ? "Enabled: sources sync on their schedule" : "Disabled: nothing syncs"}
                            className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                                value.isActive ? "bg-success" : "bg-track"
                            }`}
                        >
                            <span
                                className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-on-solid shadow-sm transition-transform duration-200 ${
                                    value.isActive ? "translate-x-5" : ""
                                }`}
                            />
                        </button>
                    </div>
                </div>
                )}
                <div className="space-y-1.5">
                    <label className={LABEL_CLASS}>Tracker</label>
                    <TrackerSelect
                        value={value.definitionSlug}
                        onChange={handleDefinitionChange}
                        items={definitions.map((d) => ({ value: d.slug, name: d.name, slug: d.slug, label: d.abbr }))}
                        exclude={lockDefinition ? [] : excludeDefinitionSlugs}
                        placeholder={definitions.length ? "Choose a tracker" : "Loading..."}
                        disabled={disabled || lockDefinition || definitions.length === 0}
                        size="md"
                        className="w-full"
                    />
                    {lockDefinition && (
                        <p className={HELP_CLASS}>{lockedHelp}</p>
                    )}
                </div>
                <div className="space-y-1.5">
                    <label htmlFor="tracker-name" className={LABEL_CLASS}>Name</label>
                    <input
                        id="tracker-name"
                        type="text"
                        value={value.name}
                        disabled={disabled}
                        onChange={(e) => set({ name: e.target.value })}
                        placeholder="e.g. TorrentLeech"
                        className={INPUT_CLASS}
                    />
                </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                    <label htmlFor="tracker-url" className={LABEL_CLASS}>Base URL</label>
                    <input
                        id="tracker-url"
                        type="text"
                        value={value.url}
                        disabled={disabled}
                        onChange={(e) => set({ url: e.target.value })}
                        placeholder="https://torrentleech.org"
                        className={`${INPUT_CLASS} font-mono`}
                    />
                    {selectedDef?.default_urls && selectedDef.default_urls.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className={HELP_CLASS}>Presets:</span>
                            {selectedDef.default_urls.map((u) => (
                                <button
                                    key={u}
                                    type="button"
                                    disabled={disabled}
                                    onClick={() => set({ url: u })}
                                    className={`text-2xs px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
                                        value.url === u
                                            ? "bg-accent-soft border-accent-line text-accent-strong font-semibold"
                                            : "bg-well border-line-strong text-fg-secondary hover:bg-muted"
                                    }`}
                                >
                                    {u}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                        <label htmlFor="tracker-join-date" className={LABEL_CLASS}>Join Date</label>
                        {canAutoJoinDate && (
                            <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={value.autoJoinDate}
                                    disabled={disabled}
                                    onChange={(e) =>
                                        set({ autoJoinDate: e.target.checked, joinDate: e.target.checked ? "" : value.joinDate })
                                    }
                                    className="w-3.5 h-3.5 rounded text-accent-fg border-line-emphasis focus:ring-focus cursor-pointer"
                                />
                                <span className={HELP_CLASS}>Fill in automatically</span>
                            </label>
                        )}
                    </div>
                    <input
                        id="tracker-join-date"
                        type="datetime-local"
                        step="1"
                        value={value.joinDate}
                        onChange={(e) => set({ joinDate: e.target.value })}
                        disabled={disabled || (canAutoJoinDate && value.autoJoinDate)}
                        className={INPUT_CLASS}
                    />
                    {canAutoJoinDate && value.autoJoinDate && (
                        <p className={HELP_CLASS}>Taken from the tracker's API the first time it syncs.</p>
                    )}
                </div>
            </div>
        </div>
    );
}
