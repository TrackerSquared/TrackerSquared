import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";

interface FilterPopoverProps {
    // What the filter is set to, shown on the button, e.g. "Any" or "2 selected".
    summary: string;
    // Muted text before the summary, e.g. "Avoid:".
    prefix?: string;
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
export function FilterPopover({ summary, prefix, active, heading, onReset, children, id, width = 288 }: FilterPopoverProps) {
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
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs rounded-xl border transition-all text-left select-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                    isOpen
                        ? "border-blue-500 ring-2 ring-blue-500/20 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        : active
                          ? "border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                          : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600"
                }`}
            >
                <span className="truncate font-medium max-w-48">
                    {prefix && <span className="font-normal text-slate-400 dark:text-slate-500 mr-1">{prefix}</span>}
                    {summary}
                </span>
                <svg
                    className={`w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 transition-transform duration-150 ${
                        isOpen ? "rotate-180 text-blue-600 dark:text-blue-400" : ""
                    }`}
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="2.5"
                    stroke="currentColor"
                    aria-hidden
                >
                    <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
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
                        className="z-[60] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1"
                    >
                        <div className="px-3 pt-1 pb-1.5 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            {heading}
                        </div>
                        {children}
                        <div className="mt-1 px-3 pt-1.5 pb-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <button
                                type="button"
                                onClick={onReset}
                                disabled={!active}
                                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 disabled:opacity-40 disabled:cursor-default cursor-pointer"
                            >
                                Reset
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    close();
                                    buttonRef.current?.focus();
                                }}
                                className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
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
