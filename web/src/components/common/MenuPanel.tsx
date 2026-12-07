import type { ReactNode, Ref } from "react"
import { createPortal } from "react-dom"
import { motion } from "motion/react"

export const MENU_ITEM_CLASS = "w-full block px-3 py-1.5 text-xs text-left text-fg-secondary hover:bg-muted cursor-pointer"

interface MenuPanelProps {
    // From useAnchoredPopover: render only while it's non-null.
    position: { top: number; left: number }
    panelRef: Ref<HTMLDivElement>
    width: number
    label: string
    children: ReactNode
}

// The panel of a small menu under a button, portalled to <body> so cards and
// tables can't clip it. Pair it with useAnchoredPopover.
export function MenuPanel({ position, panelRef, width, label, children }: MenuPanelProps) {
    return createPortal(
        <motion.div
            ref={panelRef}
            role="menu"
            aria-label={label}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            style={{ position: "fixed", top: position.top, left: position.left, width }}
            className="z-[60] rounded-xl bg-surface border border-line shadow-xl py-1"
        >
            {children}
        </motion.div>,
        document.body,
    )
}
