import type { FC } from "react"
import type { Automation, CreateAutomationInput } from "../../types/automation"
import { Drawer } from "../../components/common/Drawer"
import { DRAWER_BODY_CLASS } from "../../components/common/drawerStyles"
import { AutomationEditor } from "./AutomationEditor"

interface AutomationEditDrawerProps {
    isOpen: boolean
    automation: Automation | null
    onClose: () => void
    onSave: (data: CreateAutomationInput) => Promise<void>
}

const PENCIL_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L6.832 19.82a4.5 4.5 0 0 1-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 0 1 1.13-1.897L16.863 4.487Zm0 0L19.5 7.125" />
    </svg>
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
