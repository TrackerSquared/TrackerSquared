import { useEffect, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { motion, AnimatePresence } from "motion/react"

export interface DrawerProps {
    isOpen: boolean
    onClose: () => void
    title: ReactNode
    description?: ReactNode
    // Shown in a tinted tile beside the title, unless iconTile is false (for
    // logos that bring their own shape and colour).
    icon?: ReactNode
    iconTile?: boolean
    // Extra controls in the header, left of the close button.
    headerActions?: ReactNode
    width?: "md" | "lg" | "xl"
    // The drawer's content. It fills the remaining height as a column, so a
    // scrolling body (flex-1 overflow-y-auto) with a footer bar after it keeps
    // the footer pinned to the bottom.
    children: ReactNode
}

const WIDTHS = {
    md: "max-w-lg",
    lg: "max-w-xl",
    xl: "max-w-2xl",
}

// The app's slide-over panel: full height from the right, with a backdrop,
// Escape to close and the page scroll locked while open. Keep it mounted and
// toggle isOpen so it can animate out as well as in. It renders into <body>, so
// transformed or clipped ancestors (page transitions, animated steps) can't
// shift or cut it off.
export function Drawer({ isOpen, onClose, title, description, icon, iconTile = true, headerActions, width = "xl", children }: DrawerProps) {
    useEffect(() => {
        if (!isOpen) return
        const originalOverflow = document.body.style.overflow
        document.body.style.overflow = "hidden"
        return () => {
            document.body.style.overflow = originalOverflow
        }
    }, [isOpen])

    useEffect(() => {
        if (!isOpen) return
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            // Handled here, so page-level Escape handlers can leave it alone.
            e.preventDefault()
            onClose()
        }
        document.addEventListener("keydown", handleKeyDown)
        return () => document.removeEventListener("keydown", handleKeyDown)
    }, [isOpen, onClose])

    return createPortal(
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-50 overflow-hidden">
                    <motion.div
                        key="drawer-backdrop"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        onClick={onClose}
                        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs cursor-pointer"
                    />

                    <div className="fixed inset-y-0 right-0 max-w-full flex pl-4 sm:pl-10">
                        <motion.div
                            key="drawer-panel"
                            role="dialog"
                            aria-modal="true"
                            initial={{ x: "100%" }}
                            animate={{ x: 0 }}
                            exit={{ x: "100%" }}
                            transition={{ type: "spring", stiffness: 360, damping: 32 }}
                            className={`w-screen ${WIDTHS[width]} bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overscroll-contain`}
                        >
                            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    {icon && iconTile && (
                                        <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 border border-blue-200/50 dark:border-blue-900/50 shrink-0">
                                            {icon}
                                        </div>
                                    )}
                                    {icon && !iconTile && icon}
                                    <div className="min-w-0">
                                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">{title}</h2>
                                        {description && (
                                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{description}</p>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    {headerActions}
                                    <button
                                        type="button"
                                        onClick={onClose}
                                        className="w-8 h-8 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                                        title="Close (Esc)"
                                        aria-label="Close"
                                    >
                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                        </svg>
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1 min-h-0 flex flex-col">{children}</div>
                        </motion.div>
                    </div>
                </div>
            )}
        </AnimatePresence>,
        document.body
    )
}
