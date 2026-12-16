import { CustomSelect } from "./CustomSelect";
import type { ComponentProps, ReactNode } from "react";
import { TrackerAvatar } from "../ui/TrackerAvatar";

export interface TrackerSelectItem {
    value: string | number;
    name: string;
    // The definition slug, which is also what the tracker's icon is stored under.
    slug?: string;
    // Short fallback text for the icon, e.g. the definition's abbreviation.
    label?: string;
    description?: string;
    // Shown at the right of the row, e.g. a count.
    meta?: ReactNode;
    disabled?: boolean;
}

interface TrackerSelectProps {
    value: string | number;
    // Values come back as strings, as with any select; convert ids as needed.
    onChange: (value: string) => void;
    items: TrackerSelectItem[];
    // An "everything" entry, kept first, e.g. { value: 0, label: "All Trackers" }.
    allOption?: { value: string | number; label: string };
    placeholder?: string;
    disabled?: boolean;
    size?: ComponentProps<typeof CustomSelect>["size"];
    className?: string;
    triggerClassName?: string;
    id?: string;
    // Values to leave out, e.g. tracker types that have already been added.
    exclude?: (string | number)[];
    searchable?: boolean;
    highlighted?: boolean;
    prefix?: string;
    heading?: string;
    "aria-label"?: string;
    // Extra rows built from the search text, e.g. a tracker that isn't listed.
    searchExtras?: (query: string) => TrackerSelectItem[];
}

// The one dropdown for picking a tracker or tracker definition: alphabetical,
// with each tracker's icon beside its name.
export function TrackerSelect({
    value,
    onChange,
    items,
    allOption,
    placeholder = "Choose a tracker",
    disabled,
    size = "sm",
    className,
    triggerClassName,
    id,
    exclude = [],
    searchable = false,
    highlighted,
    prefix,
    heading,
    "aria-label": ariaLabel,
    searchExtras,
}: TrackerSelectProps) {
    const excluded = new Set(exclude.map(String));
    const sorted = items
        .filter((item) => !excluded.has(String(item.value)))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    const toOption = (item: TrackerSelectItem) => ({
        value: String(item.value),
        label: item.name,
        description: item.description,
        meta: item.meta,
        disabled: item.disabled,
        icon: <TrackerAvatar slug={item.slug} label={item.label} name={item.name} size="2xs" variant="blue" />,
    });
    const options = [
        ...(allOption ? [{ value: String(allOption.value), label: allOption.label }] : []),
        ...sorted.map(toOption),
    ];

    return (
        <CustomSelect
            id={id}
            value={String(value)}
            onChange={onChange}
            options={options}
            placeholder={placeholder}
            disabled={disabled}
            size={size}
            className={className}
            triggerClassName={triggerClassName}
            searchable={searchable}
            highlighted={highlighted}
            prefix={prefix}
            heading={heading}
            aria-label={ariaLabel}
            searchPlaceholder="Search trackers..."
            searchExtras={
                searchExtras && ((query) => searchExtras(query).filter((item) => !excluded.has(String(item.value))).map(toOption))
            }
        />
    );
}
