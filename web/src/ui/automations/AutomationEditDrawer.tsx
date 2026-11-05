import type { FC } from "react"
import type { Automation, CreateAutomationInput } from "../../types/automation"
import { Drawer } from "../../components/common/Drawer"
import { DRAWER_BODY_CLASS } from "../../components/common/drawerStyles"
import { AutomationEditor } from "./AutomationEditor"
import { PencilIcon } from "../../components/ui/icons"

interface AutomationEditDrawerProps {
    isOpen: boolean
    automation: Automation | null
    onClose: () => void
    onSave: (data: CreateAutomationInput) => Promise<void>
}

const PENCIL_ICON = (
    <PencilIcon className="w-5 h-5" />
)

// Edit an automation from the Automations page, which supplies its own save.
// The Drawer keeps the last content on screen while it slides out.
export const AutomationEditDrawer: FC<AutomationEditDrawerProps> = ({ isOpen, automation, onClose, onSave }) => (
    <Drawer
        isOpen={isOpen && automation !== null}
        onClose={onClose}
        title="Edit Automation"
        description={automation ? `${automation.name} (#${automation.id})` : undefined}
        icon={PENCIL_ICON}
    >
        {automation && (
            <div className={`${DRAWER_BODY_CLASS} space-y-4`}>
                <AutomationEditor key={automation.id} automation={automation} onSave={onSave} onCancel={onClose} />
            </div>
        )}
    </Drawer>
)
