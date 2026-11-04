import { useMemo } from "react";
import { CustomSelect } from "../common/CustomSelect";
import type { PathwayLinks } from "../../hooks/usePathways";
import type { PathwayTracker } from "../../types/pathways";
import { parseTypes } from "../../utils/pathwayRequirements";
import { PathwayAvatar } from "./PathwayAvatar";

interface DestinationPickerProps {
    value: string;
    onChange: (name: string) => void;
    trackers: PathwayTracker[];
    links: PathwayLinks;
    disabled?: boolean;
}

// A searchable list of every tracker in the dataset. The abbreviation and
// types are searchable too, through the option description.
export function DestinationPicker({ value, onChange, trackers, links, disabled }: DestinationPickerProps) {
    const options = useMemo(
        () =>
            trackers.map((t) => ({
                value: t.name,
                label: t.name,
                description: [t.info.abbr !== t.name ? t.info.abbr : null, parseTypes(t.info.type).join(", ")].filter(Boolean).join(" · "),
                icon: <PathwayAvatar name={t.name} abbr={t.info.abbr} links={links} size="2xs" />,
                meta: t.is_member ? <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400">Member</span> : undefined,
            })),
        [trackers, links]
    );

    return (
        <CustomSelect
            value={value}
            onChange={onChange}
            options={options}
            placeholder={disabled ? "Loading trackers..." : "Choose a tracker to join"}
            searchable
            searchPlaceholder="Search name, abbreviation or type..."
            highlighted={Boolean(value)}
            size="md"
            className="w-full"
            disabled={disabled}
            aria-label="Destination tracker"
        />
    );
}
