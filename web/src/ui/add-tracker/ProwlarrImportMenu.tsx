import { useAnchoredPopover } from "../../hooks/useAnchoredPopover"
import { MenuDivider, MenuItem, MenuPanel } from "../../components/common/MenuPanel"
import { iconButtonClass } from "../../components/ui/buttonStyles"
import { IntegrationLogo } from "../../components/ui/IntegrationLogo"
import { XIcon } from "../../components/ui/icons"
import type { ImportSelection } from "../prowlarr/importGroups"

const MENU_WIDTH = 260

interface ProwlarrImportMenuProps {
    // The indexers being imported, if any.
    selection: ImportSelection | null
    // The tracker has been created, so the import can no longer change.
    imported: boolean
    onPick: () => void
    onClear: () => void
    disabled?: boolean
}

// The details step's Prowlarr icon. Its menu starts an import, or says which
// indexers are being imported and offers to change or clear them. While an
// import can still be cleared, a small red cross on the icon says so.
export function ProwlarrImportMenu({ selection, imported, onPick, onClear, disabled = false }: ProwlarrImportMenuProps) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(MENU_WIDTH, "right")
    const clearable = selection !== null && !imported
    const label = selection ? (imported ? "Imported from Prowlarr" : "Importing from Prowlarr") : "Import from Prowlarr"

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                disabled={disabled}
                aria-haspopup={imported ? "dialog" : "menu"}
                aria-expanded={isOpen}
                aria-label={label}
                title={label}
                className={`${iconButtonClass("ghost", "md")} relative shrink-0`}
            >
                <IntegrationLogo name="prowlarr" size="xs" />
                {clearable && (
                    <span
                        aria-hidden
                        className="absolute top-0.5 right-0.5 w-3 h-3 rounded-full bg-danger text-on-solid ring-2 ring-surface flex items-center justify-center"
                    >
                        <XIcon className="w-2! h-2!" strokeWidth={3.5} />
                    </span>
                )}
            </button>

            {position && (
                <MenuPanel
                    position={position}
                    panelRef={panelRef}
                    onClose={close}
                    width={MENU_WIDTH}
                    label={label}
                    // Once imported it only says what was imported: nothing to choose.
                    role={imported ? "dialog" : "menu"}
                >
                    <div className="px-3 pt-1 pb-1.5">
                        <div className="text-3xs font-bold text-fg-subtle uppercase tracking-wider">{label}</div>
                        <p className="mt-1 text-xs text-fg-muted">
                            {selection
                                ? selection.indexerNames.join(", ")
                                : "Fill this in from indexers you already have in Prowlarr."}
                        </p>
                    </div>
                    {!imported && <MenuDivider />}
                    {!selection && <MenuItem onSelect={onPick}>Choose indexers…</MenuItem>}
                    {clearable && (
                        <>
                            <MenuItem onSelect={onPick}>Change indexers…</MenuItem>
                            <MenuItem onSelect={onClear}>Clear import</MenuItem>
                        </>
                    )}
                </MenuPanel>
            )}
        </>
    )
}
