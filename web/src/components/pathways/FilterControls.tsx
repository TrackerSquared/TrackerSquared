import type { ReactNode } from "react";
import { CheckIcon, SearchIcon } from "../ui/icons";
import { inputClass } from "../ui/formStyles"

// Small filter controls shared by the Pathways tabs, styled to sit beside the
// toolbar selects.

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
    return (
        <div className="relative">
            <input
                type="search"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={placeholder}
                aria-label={placeholder}
                className={`${inputClass("md")} w-full pl-9 font-semibold`}
            />
            <SearchIcon className="w-4 h-4 text-fg-subtle absolute left-3 top-2.5" />
        </div>
    );
}

// An on/off pill. Pressed pills take the accent colour, like a highlighted select.
export function FilterToggle({
    pressed,
    onChange,
    children,
    title,
}: {
    pressed: boolean;
    onChange: (pressed: boolean) => void;
    children: ReactNode;
    title?: string;
}) {
    return (
        <button
            type="button"
            aria-pressed={pressed}
            title={title}
            onClick={() => onChange(!pressed)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                pressed
                    ? "bg-accent-soft border-accent-line text-accent-strong"
                    : "bg-surface border-line text-fg-muted hover:text-fg hover:border-line-emphasis"
            }`}
        >
            {pressed && (
                <CheckIcon className="w-3 h-3" strokeWidth={3} />
            )}
            {children}
        </button>
    );
}
