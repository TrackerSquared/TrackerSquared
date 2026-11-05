import type { ReactNode } from "react"
import { CustomSelect, type CustomSelectOption } from "./CustomSelect"
import { IconButton } from "../ui/Button"
import { XIcon } from "../ui/icons"

interface MultiSelectListProps {
    // Values come back as strings, as with any select; convert ids as needed.
    value: string[]
    onChange: (value: string[]) => void
    options: CustomSelectOption[]
    // Shown on the dropdown, e.g. "Add a tracker".
    placeholder: string
    // Shown on the dropdown once everything has been added.
    allAddedLabel?: string
    // Shown instead of the list when nothing is picked.
    emptyMessage?: ReactNode
    searchable?: boolean
    searchPlaceholder?: string
    "aria-label"?: string
}

// Picking several things from a dropdown: each pick is added as a row below
// it, and removed with its ✕. The dropdown only offers what isn't added yet.
export function MultiSelectList({
    value,
    onChange,
    options,
    placeholder,
    allAddedLabel = "All added",
    emptyMessage,
    searchable,
    searchPlaceholder,
    "aria-label": ariaLabel,
}: MultiSelectListProps) {
    const picked = new Set(value)
    const remaining = options.filter((o) => !picked.has(o.value))
    const byValue = new Map(options.map((o) => [o.value, o]))

    return (
        <div className="space-y-2">
            <CustomSelect
                value=""
                onChange={(v) => v && onChange([...value, v])}
                options={remaining}
                placeholder={remaining.length === 0 && options.length > 0 ? allAddedLabel : placeholder}
                disabled={remaining.length === 0}
                searchable={searchable}
                searchPlaceholder={searchPlaceholder}
                className="w-full"
                aria-label={ariaLabel}
            />
            {value.length === 0 ? (
                emptyMessage && <p className="text-xs text-slate-400 dark:text-slate-500">{emptyMessage}</p>
            ) : (
                <ul className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {value.map((v) => {
                        const option = byValue.get(v)
                        return (
                            <li key={v} className="flex items-center gap-2.5 pl-3 pr-1.5 py-1.5">
                                {option?.icon}
                                <span className="flex-1 min-w-0 text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {option?.label ?? `#${v}`}
                                </span>
                                <IconButton
                                    variant="ghost"
                                    size="sm"
                                    icon={<XIcon />}
                                    onClick={() => onChange(value.filter((x) => x !== v))}
                                    title={`Remove ${option?.label ?? `#${v}`}`}
                                    aria-label={`Remove ${option?.label ?? `#${v}`}`}
                                />
                            </li>
                        )
                    })}
                </ul>
            )}
        </div>
    )
}
