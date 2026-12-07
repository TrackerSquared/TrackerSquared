import { createContext, useContext, type ReactNode, type Ref } from "react"
import { createPortal } from "react-dom"
import { Link } from "react-router-dom"
import { motion } from "motion/react"

const ITEM_CLASS = "w-full block px-3 py-1.5 text-xs text-left cursor-pointer"
const TONES = {
    default: "text-fg-secondary hover:bg-muted",
    danger: "text-danger-fg hover:bg-danger-soft",
}
const DISABLED_ITEM_CLASS = "w-full block px-3 py-1.5 text-xs text-left text-fg-subtle cursor-not-allowed"

// Lets an item close the menu it's in before doing its thing.
const CloseMenuContext = createContext<() => void>(() => {})

interface MenuPanelProps {
    // From useAnchoredPopover: render only while it's non-null.
    position: { top: number; left: number }
    panelRef: Ref<HTMLDivElement>
    onClose: () => void
    width: number
    label: string
    // "dialog" for a panel that only shows information, with no items.
    role?: "menu" | "dialog"
    children: ReactNode
}

// The panel of a small menu under a button, portalled to <body> so cards and
// tables can't clip it. Pair it with useAnchoredPopover, and fill it with
// MenuItem, MenuLinkItem and MenuDivider.
export function MenuPanel({ position, panelRef, onClose, width, label, role = "menu", children }: MenuPanelProps) {
    return createPortal(
        <CloseMenuContext.Provider value={onClose}>
            <motion.div
                ref={panelRef}
                role={role}
                aria-label={label}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.12 }}
                style={{ position: "fixed", top: position.top, left: position.left, width }}
                className="z-[60] rounded-xl bg-surface border border-line shadow-xl py-1"
            >
                {children}
            </motion.div>
        </CloseMenuContext.Provider>,
        document.body,
    )
}

interface MenuItemProps {
    onSelect: () => void
    tone?: keyof typeof TONES
    children: ReactNode
}

// A menu action. Closes the menu, then runs onSelect.
export function MenuItem({ onSelect, tone = "default", children }: MenuItemProps) {
    const close = useContext(CloseMenuContext)
    return (
        <button
            role="menuitem"
            type="button"
            onClick={() => {
                close()
                onSelect()
            }}
            className={`${ITEM_CLASS} ${TONES[tone]}`}
        >
            {children}
        </button>
    )
}

// A menu item that goes to another page.
export function MenuLinkItem({ to, children }: { to: string; children: ReactNode }) {
    const close = useContext(CloseMenuContext)
    return (
        <Link role="menuitem" to={to} onClick={close} className={`${ITEM_CLASS} ${TONES.default}`}>
            {children}
        </Link>
    )
}

// An item that can't be used right now; title says why.
export function MenuDisabledItem({ title, children }: { title: string; children: ReactNode }) {
    return (
        <span role="menuitem" aria-disabled="true" title={title} className={DISABLED_ITEM_CLASS}>
            {children}
        </span>
    )
}

export function MenuDivider() {
    return <div className="my-1 border-t border-line-subtle" />
}
