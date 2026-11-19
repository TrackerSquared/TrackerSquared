import type { Tracker } from "../../types/tracker"
import { TrackerAvatar } from "../ui/TrackerAvatar"
import { MultiSelectList } from "./MultiSelectList"

interface TrackerMultiSelectProps {
    // Tracker slugs.
    value: string[]
    onChange: (value: string[]) => void
    trackers: Tracker[]
    placeholder?: string
    emptyMessage?: string
    "aria-label"?: string
}

// Picking several trackers: the tracker dropdown, with each pick listed below
// it with its icon and a ✕ to remove it.
export function TrackerMultiSelect({
    value,
    onChange,
    trackers,
    placeholder = "Add a tracker",
    emptyMessage,
    "aria-label": ariaLabel,
}: TrackerMultiSelectProps) {
    const options = [...trackers]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
        .map((t) => ({
            value: t.slug,
            label: t.name,
            icon: <TrackerAvatar slug={t.slug} label={t.definition?.abbr} name={t.name} size="2xs" variant="blue" />,
        }))

    return (
        <MultiSelectList
            value={value}
            onChange={onChange}
            options={options}
            placeholder={placeholder}
            allAddedLabel="All trackers added"
            emptyMessage={emptyMessage}
            searchable={trackers.length > 6}
            searchPlaceholder="Search trackers..."
            aria-label={ariaLabel}
        />
    )
}
