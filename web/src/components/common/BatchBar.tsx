import { useEffect, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";

interface BatchBarProps {
    count: number;
    onClear: () => void;
    // Extra detail after the count, e.g. how many selected rows are off-screen.
    note?: ReactNode;
    // The page's actions: BatchBarButton and BatchBarMenu.
    children: ReactNode;
}

// The floating bar for acting on selected table rows. It slides up from the
// bottom when something is selected and covers nothing it doesn't need to:
// pages should keep enough bottom padding for it (BATCH_BAR_SPACE_CLASS).
// Escape clears the selection, unless a dialog or popover is open.
export function BatchBar({ count, onClear, note, children }: BatchBarProps) {
    // Keeps showing the last count while the bar animates away.
    const [shownCount, setShownCount] = useState(count);
    if (count > 0 && count !== shownCount) setShownCount(count);

    useEffect(() => {
        if (count === 0) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape" || e.defaultPrevented) return;
            if (document.querySelector('[role="dialog"], [role="listbox"]')) return;
            onClear();
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [count, onClear]);

    return (
        <AnimatePresence>
            {count > 0 && (
                <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 16 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="fixed bottom-6 inset-x-0 z-40 flex justify-center px-4 pointer-events-none"
                >
                    <div
                        role="toolbar"
                        aria-label="Actions for selected rows"
                        className="pointer-events-auto flex flex-wrap items-center gap-2 sm:gap-3 bg-slate-900/95 text-white backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl border border-slate-700/60 text-xs"
                    >
                        <div className="flex items-center gap-2 pr-2 border-r border-slate-700">
                            <span className="min-w-5 h-5 px-1.5 rounded-full bg-blue-500 text-white font-bold flex items-center justify-center text-[11px] tabular-nums">
                                {shownCount.toLocaleString()}
                            </span>
                            <span className="font-semibold text-slate-200 hidden sm:inline">selected</span>
                            {note && <span className="text-slate-400 hidden sm:inline">{note}</span>}
                        </div>

                        {children}

                        <button
                            type="button"
                            onClick={onClear}
                            title="Clear selection (Esc)"
                            aria-label="Clear selection"
                            className="ml-1 text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

// Bottom padding that keeps the bar clear of a page's last content, so
// nothing has to move when the bar appears.
export const BATCH_BAR_SPACE_CLASS = "pb-24";

const SPINNER = (
    <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
        />
    </svg>
);

interface BatchBarButtonProps {
    label: string;
    icon?: ReactNode;
    onClick: () => void;
    // Swaps the icon for a spinner, only if the work takes a moment.
    busy?: boolean;
    disabled?: boolean;
    tone?: "default" | "danger";
    title?: string;
    ref?: Ref<HTMLButtonElement>;
    "aria-expanded"?: boolean;
}

export function BatchBarButton({
    label,
    icon,
    onClick,
    busy = false,
    disabled = false,
    tone = "default",
    title,
    ref,
    "aria-expanded": ariaExpanded,
}: BatchBarButtonProps) {
    const showSpinner = useDelayedFlag(busy);
    return (
        <button
            ref={ref}
            type="button"
            onClick={onClick}
            disabled={disabled || busy}
            title={title}
            aria-expanded={ariaExpanded}
            aria-haspopup={ariaExpanded !== undefined ? "dialog" : undefined}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-xl transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                tone === "danger"
                    ? "bg-red-600/80 hover:bg-red-600 text-white"
                    : "bg-slate-800 hover:bg-slate-700 text-slate-100 hover:text-white"
            }`}
        >
            {showSpinner ? SPINNER : icon}
            <span>{label}</span>
        </button>
    );
}

interface BatchBarMenuProps extends Omit<BatchBarButtonProps, "onClick" | "ref" | "aria-expanded"> {
    // Width of the panel in pixels.
    width: number;
    heading: string;
    children: (close: () => void) => ReactNode;
}

// A bar button that opens a small panel above it, e.g. a list of choices.
export function BatchBarMenu({ width, heading, children, ...button }: BatchBarMenuProps) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(width, "left", "above");
    return (
        <>
            <BatchBarButton {...button} ref={buttonRef} onClick={toggle} aria-expanded={isOpen} />
            {position &&
                createPortal(
                    // The outer box sits on the button's top edge and lifts the
                    // panel by its own height; motion owns the inner transform.
                    <div style={{ position: "fixed", top: position.top, left: position.left, width, transform: "translateY(-100%)" }} className="z-[60]">
                        <motion.div
                            ref={panelRef}
                            role="dialog"
                            aria-label={heading}
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.12 }}
                            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1 text-slate-700 dark:text-slate-300"
                        >
                            <div className="px-3 pt-1 pb-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                                {heading}
                            </div>
                            {children(close)}
                        </motion.div>
                    </div>,
                    document.body
                )}
        </>
    );
}
