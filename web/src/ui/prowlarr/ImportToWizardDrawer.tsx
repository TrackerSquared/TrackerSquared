import { useNavigate } from "react-router-dom"
import { ImportIndexersDrawer } from "./ImportIndexersDrawer"
import { importWizardPath } from "./importGroups"

// The import drawer for pages outside the add-tracker wizard: picking indexers
// opens the wizard filled in from them.
export function ImportToWizardDrawer({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
    const navigate = useNavigate()
    return (
        <ImportIndexersDrawer
            isOpen={isOpen}
            onClose={onClose}
            onSelect={(selection) => navigate(importWizardPath(selection.prowlarrIds))}
        />
    )
}
