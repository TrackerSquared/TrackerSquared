import type { ReactNode } from "react";
import { AnimatedHeight } from "./AnimatedHeight";
import { ChevronDownIcon } from "../ui/icons";

// A quiet text button that shows or hides a section, with a chevron that
// turns when it's open. Pair it with <Collapse> for the section itself; they're
// separate so the button can sit in a header away from what it opens.
export function DisclosureToggle({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer transition-colors"
        >
            <span>{children}</span>
            <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={2.5} />
        </button>
    );
}

// Content that slides open and closed.
export function Collapse({ open, children, className = "" }: { open: boolean; children: ReactNode; className?: string }) {
    return (
        <AnimatedHeight className={className}>
            {open && children}
        </AnimatedHeight>
    );
}
