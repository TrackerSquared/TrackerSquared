import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { queries } from "../../api/queries"
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover"
import { ImportIndexersDrawer } from "../../ui/prowlarr/ImportIndexersDrawer"
import { MENU_ITEM_CLASS, MenuPanel } from "../common/MenuPanel"
import { buttonClass } from "../ui/buttonStyles"
import { ChevronDownIcon, PlusIcon } from "../ui/icons"

const MENU_WIDTH = 200

// "Add Tracker", with an arrow beside it offering an import from Prowlarr when
// Prowlarr is set up. Without Prowlarr it's a plain button. Importing picks the
// indexers here, then opens the add-tracker wizard filled in from them.
export function AddTrackerButton({ className = "" }: { className?: string }) {
    const navigate = useNavigate()
    const { data: prowlarrConfigured } = useQuery(queries.prowlarr.configured())
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(MENU_WIDTH, "right")
    const [importOpen, setImportOpen] = useState(false)

    if (prowlarrConfigured !== true) {
        return (
            <Link to="/trackers/new" className={`${buttonClass("primary")} ${className}`}>
                <PlusIcon />
                Add Tracker
            </Link>
        )
    }

    return (
        <>
            <div className={`inline-flex items-stretch ${className}`}>
                <Link to="/trackers/new" className={`${buttonClass("primary")} rounded-r-none! flex-1`}>
                    <PlusIcon />
                    Add Tracker
                </Link>
                <button
                    ref={buttonRef}
                    type="button"
                    onClick={toggle}
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    aria-label="More ways to add a tracker"
                    title="More ways to add a tracker"
                    className={`${buttonClass("primary")} rounded-l-none! px-2! border-l-on-solid/25!`}
                >
                    <ChevronDownIcon className={`transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} strokeWidth={2.5} />
                </button>
            </div>

            {position && (
                <MenuPanel position={position} panelRef={panelRef} width={MENU_WIDTH} label="Add a tracker">
                    <Link role="menuitem" to="/trackers/new" onClick={close} className={MENU_ITEM_CLASS}>
                        Manually add tracker
                    </Link>
                    <button
                        role="menuitem"
                        type="button"
                        onClick={() => {
                            close()
                            setImportOpen(true)
                        }}
                        className={MENU_ITEM_CLASS}
                    >
                        Import from Prowlarr
                    </button>
                </MenuPanel>
            )}

            <ImportIndexersDrawer
                isOpen={importOpen}
                onClose={() => setImportOpen(false)}
                onSelect={(selection) => navigate(`/trackers/new?prowlarr=${selection.prowlarrIds.join(",")}`)}
            />
        </>
    )
}
