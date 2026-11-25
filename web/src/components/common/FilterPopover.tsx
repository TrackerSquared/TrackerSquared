import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { ChevronDownIcon } from "../ui/icons";

interface FilterPopoverProps {
    // What the filter is set to, shown on the button, e.g. "Any" or "2 selected".
    summary: string;
    // Muted text before the summary, e.g. "Avoid:".
    prefix?: string;
    // Makes the button just this icon, e.g. for a panel of options. The
    // summary then becomes its tooltip and accessible name.
    icon?: ReactNode;
    // Tints the button, as a filter that's narrowing the results.
    active: boolean;
    // The small heading at the top of the panel.
    heading: string;
    onReset: () => void;
    children: ReactNode;
    id?: string;
    width?: number;
}

// A filter button that opens a panel of settings, styled like the selects
// beside it. The panel is portalled to <body> so cards can't clip it.
export function FilterPopover({ summary, prefix, icon, active, heading, onReset, children, id, width = 288 }: FilterPopoverProps) {
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(width, "left");

    return (
        <>
            <button
                ref={buttonRef}
                id={id}
                type="button"
                onClick={toggle}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-label={icon ? `${heading}: ${summary}` : undefined}
                title={icon ? `${heading}: ${summary}` : undefined}
                className={`flex items-center justify-between gap-2 ${icon ? "p-1.5" : "px-2.5 py-1.5"} text-xs rounded-xl border transition-all text-left select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                    isOpen
                        ? "border-focus ring-2 ring-focus/20 bg-raised text-fg"
                        : active
                          ? "border-accent-line bg-accent-soft text-accent-strong"
                          : "border-line-strong bg-raised text-fg hover:border-line-emphasis"
                }`}
            >
                {icon ? (
                    <span className="shrink-0 [&_svg]:w-4 [&_svg]:h-4">{icon}</span>
                ) : (
                    <>
                        <span className="truncate font-medium max-w-48">
                            {prefix && <span className="font-normal text-fg-subtle mr-1">{prefix}</span>}
                            {summary}
                        </span>
                        <ChevronDownIcon className={`w-3.5 h-3.5 text-fg-subtle shrink-0 transition-transform duration-150 ${
                                isOpen ? "rotate-180 text-accent-fg" : ""
                            }`} strokeWidth={2.5} />
                    </>
                )}
            </button>

            {position &&
                createPortal(
                    <motion.div
                        ref={panelRef}
                        role="dialog"
                        aria-label={heading}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.12 }}
                        style={{ position: "fixed", top: position.top, left: position.left, width }}
                        className="z-[60] rounded-xl bg-surface border border-line shadow-xl py-1"
                    >
                        <div className="px-3 pt-1 pb-1.5 text-3xs font-bold text-fg-subtle uppercase tracking-wider">
                            {heading}
                        </div>
                        {children}
                        <div className="mt-1 px-3 pt-1.5 pb-1 border-t border-line-subtle flex items-center justify-between">
                            <button
                                type="button"
                                onClick={onReset}
                                disabled={!active}
                                className="text-xs font-semibold text-accent-fg hover:text-accent-strong disabled:opacity-40 disabled:cursor-default cursor-pointer"
                            >
                                Reset
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    close();
                                    buttonRef.current?.focus();
                                }}
                                className="text-xs font-semibold text-fg-muted hover:text-fg cursor-pointer"
                            >
                                Done
                            </button>
                        </div>
                    </motion.div>,
                    document.body
                )}
        </>
    );
}
