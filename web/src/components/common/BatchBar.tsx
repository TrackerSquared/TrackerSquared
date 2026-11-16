import { useEffect, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";
import { SpinnerIcon, XIcon } from "../ui/icons";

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
            if (document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]')) return;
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
                        className="pointer-events-auto flex flex-wrap items-center gap-2 sm:gap-3 bg-inverse/95 text-on-inverse backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-2xl border border-on-inverse/15 text-xs"
                    >
                        <div className="flex items-center gap-2 pr-2 border-r border-on-inverse/20">
                            <span className="min-w-5 h-5 px-1.5 rounded-full bg-accent text-on-solid font-bold flex items-center justify-center text-[11px] tabular-nums">
                                {shownCount.toLocaleString()}
                            </span>
                            <span className="font-semibold text-on-inverse/85 hidden sm:inline">selected</span>
                            {note && <span className="text-on-inverse/60 hidden sm:inline">{note}</span>}
                        </div>

                        {children}

                        <button
                            type="button"
                            onClick={onClear}
                            title="Clear selection (Esc)"
                            aria-label="Clear selection"
                            className="ml-1 text-on-inverse/60 hover:text-on-inverse p-1 rounded-lg hover:bg-on-inverse/10 transition-colors cursor-pointer"
                        >
                            <XIcon className="w-4 h-4" />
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
    <SpinnerIcon className="w-3.5 h-3.5" />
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
                    ? "bg-danger/80 hover:bg-danger text-on-solid"
                    : "bg-on-inverse/10 hover:bg-on-inverse/20 text-on-inverse"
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
                            className="rounded-xl bg-surface border border-line shadow-xl py-1 text-fg-secondary"
                        >
                            <div className="px-3 pt-1 pb-1.5 text-[10px] font-bold text-fg-subtle uppercase tracking-wider">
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
