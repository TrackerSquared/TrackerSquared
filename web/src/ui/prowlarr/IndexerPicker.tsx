import type { ReactNode } from "react"
import { SearchIcon, SpinnerIcon } from "../../components/ui/icons"
import { inputClass } from "../../components/ui/formStyles"
import { PROWLARR_COLOR, toneStyle } from "../../utils/theme"

// The pieces the Prowlarr indexer drawers share: linking indexers to a tracker
// (LinkIndexersDrawer) and importing a tracker from them (ImportIndexersDrawer).

export function IndexerSearchInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    return (
        <div className="relative flex-1">
            <input
                type="text"
                placeholder="Search indexers by name or URL..."
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={`${inputClass("sm")} w-full pl-8`}
            />
            <SearchIcon className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2" />
        </div>
    )
}

// The bar above the list: search, and whatever else the drawer adds.
export function IndexerToolbar({ children }: { children: ReactNode }) {
    return <div className="p-4 border-b border-line-subtle bg-well flex flex-col gap-2.5 shrink-0">{children}</div>
}

// The scrolling list between the toolbar and the footer.
export function IndexerListBody({ children }: { children: ReactNode }) {
    return <div className="p-4 flex-1 overflow-y-auto overscroll-contain space-y-2 min-h-0">{children}</div>
}

export function IndexerListLoading() {
    return (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-fg-muted">
            <SpinnerIcon className="w-6 h-6 text-accent-fg" />
            <span className="text-xs font-medium">Fetching indexers from Prowlarr...</span>
        </div>
    )
}

export function IndexerListEmpty({ children }: { children: ReactNode }) {
    return <div className="py-12 text-center text-fg-muted text-xs">{children}</div>
}

// The bar under the list: a summary on the left, buttons on the right.
export function IndexerPickerFooter({ summary, children }: { summary: ReactNode; children: ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-line-subtle bg-well shrink-0">
            <div className="text-xs font-semibold text-fg-muted min-w-0 truncate">{summary}</div>
            <div className="flex items-center gap-2.5 shrink-0">{children}</div>
        </div>
    )
}

// A small tag in Prowlarr's colour, such as "URL Match".
export function ProwlarrTag({ children }: { children: ReactNode }) {
    return (
        <span
            style={toneStyle(PROWLARR_COLOR)}
            className="inline-flex items-center gap-0.5 text-3xs font-semibold text-tone-fg bg-tone-soft border border-tone-line px-1.5 py-0.2 rounded-full shrink-0"
        >
            {children}
        </span>
    )
}

export function IndexerEnabledChip({ enabled }: { enabled: boolean }) {
    return (
        <span
            className={`text-3xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                enabled ? "bg-success-soft text-success-strong ring-1 ring-success-line" : "bg-muted text-fg-muted"
            }`}
        >
            {enabled ? "Enabled" : "Disabled"}
        </span>
    )
}

interface IndexerRowProps {
    name: string
    url?: string
    enabled: boolean
    selected: boolean
    onToggle: () => void
    // Shown greyed out and can't be ticked.
    disabled?: boolean
    // Tags after the name.
    tags?: ReactNode
}

// One indexer with a checkbox.
export function IndexerRow({ name, url, enabled, selected, onToggle, disabled = false, tags }: IndexerRowProps) {
    return (
        <label
            className={`flex items-start gap-3 p-3 rounded-xl border transition-all select-none ${
                disabled
                    ? "bg-raised border-line text-fg-muted opacity-70 cursor-not-allowed"
                    : selected
                      ? "bg-accent-soft/60 border-accent-line text-fg shadow-2xs cursor-pointer"
                      : "bg-raised border-line-strong hover:bg-muted text-fg-secondary cursor-pointer"
            }`}
        >
            <input
                type="checkbox"
                checked={selected}
                onChange={onToggle}
                disabled={disabled}
                className="mt-0.5 rounded border-line-emphasis bg-raised text-accent-fg focus:ring-focus h-4 w-4 cursor-pointer disabled:cursor-not-allowed"
            />
            <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 truncate">
                        <span className="font-bold text-xs truncate">{name}</span>
                        {tags}
                    </div>
                    <IndexerEnabledChip enabled={enabled} />
                </div>
                {url && <p className="text-2xs text-fg-muted truncate mt-0.5">{url}</p>}
            </div>
        </label>
    )
}
