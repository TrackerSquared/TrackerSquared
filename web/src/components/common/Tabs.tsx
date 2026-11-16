import type { ReactNode } from "react";

export interface TabItem<T extends string> {
    id: T;
    label: string;
    icon?: ReactNode;
    // Shown after the label, e.g. a count or warning dot.
    badge?: ReactNode;
    // Hover text saying what the tab holds.
    title?: string;
}

interface TabsProps<T extends string> {
    tabs: readonly TabItem<T>[];
    value: T;
    onChange: (id: T) => void;
    "aria-label": string;
    // Extra classes on the bar, e.g. negative margins to run edge to edge.
    className?: string;
}

// The underlined tab bar used for switching sections of a page, e.g.
// Analytics' tabs and the definition editor's.
export function Tabs<T extends string>({ tabs, value, onChange, "aria-label": ariaLabel, className = "" }: TabsProps<T>) {
    return (
        <div className={`border-b border-line ${className}`}>
            <nav role="tablist" aria-label={ariaLabel} className="flex gap-1 sm:gap-3 overflow-x-auto scrollbar-none pb-px">
                {tabs.map((tab) => {
                    const isActive = value === tab.id;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            title={tab.title}
                            onClick={() => onChange(tab.id)}
                            className={`group inline-flex items-center gap-2 py-3 px-3 sm:px-4 border-b-2 font-semibold text-xs sm:text-sm whitespace-nowrap transition-all cursor-pointer ${
                                isActive
                                    ? "border-accent text-accent-fg"
                                    : "border-transparent text-fg-muted hover:text-fg hover:border-line-emphasis"
                            }`}
                        >
                            {tab.icon && (
                                <span
                                    className={`[&>svg]:w-4 [&>svg]:h-4 ${
                                        isActive
                                            ? "text-accent-fg"
                                            : "text-fg-subtle group-hover:text-fg-secondary"
                                    }`}
                                >
                                    {tab.icon}
                                </span>
                            )}
                            <span>{tab.label}</span>
                            {tab.badge}
                        </button>
                    );
                })}
            </nav>
        </div>
    );
}
