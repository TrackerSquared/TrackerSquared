import { ChevronDownIcon, ChevronUpIcon } from "../ui/icons";
import type { SortDirection } from "../../utils/tableSort";

interface SortableHeaderProps<F extends string> {
    field: F;
    label: string;
    sortField: F;
    sortDirection: SortDirection;
    onSort: (field: F) => void;
    align?: "left" | "right";
    className?: string;
    title?: string;
}

// A sortable table column heading, styled like the Trackers table: the sorted
// column shows its direction, the others hint on hover. Pair with nextSort
// (utils/tableSort) for the click behaviour.
export function SortableHeader<F extends string>({
    field,
    label,
    sortField,
    sortDirection,
    onSort,
    align = "left",
    className = "",
    title,
}: SortableHeaderProps<F>) {
    const isSorted = sortField === field;
    const iconClass = "w-3 h-3 shrink-0";
    const Icon = isSorted && sortDirection === "asc" ? ChevronUpIcon : ChevronDownIcon;
    return (
        <th
            scope="col"
            aria-sort={isSorted ? (sortDirection === "asc" ? "ascending" : "descending") : undefined}
            className={`py-3 px-3 whitespace-nowrap ${align === "right" ? "text-right" : "text-left"} ${className}`}
        >
            <button
                type="button"
                title={title}
                onClick={() => onSort(field)}
                className={`group/sort inline-flex items-center gap-1 uppercase tracking-wider cursor-pointer hover:text-fg-secondary transition-colors ${
                    align === "right" ? "flex-row-reverse" : ""
                } ${isSorted ? "text-fg-secondary" : ""}`}
            >
                <span>{label}</span>
                <Icon
                    className={`${iconClass} ${
                        isSorted ? "text-accent-fg" : "opacity-0 group-hover/sort:opacity-100 transition-opacity"
                    }`}
                    strokeWidth={2.5}
                />
            </button>
        </th>
    );
}
