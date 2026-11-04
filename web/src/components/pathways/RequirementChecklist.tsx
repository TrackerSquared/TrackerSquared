import { Fragment } from "react";
import { MetricIcon, UserGroupBadgeIcon } from "../tracker/ProgressionIcons";
import type { ItemState, RequirementItem, RequirementLeaf } from "../../utils/pathwayRequirements";

// Renders flattened pathway requirements as a checklist. Every string comes
// from third-party data, so it's only ever rendered as text.

function StateIcon({ state }: { state: ItemState }) {
    switch (state) {
        case "met":
            return (
                <svg className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" strokeWidth="3" stroke="currentColor" aria-label="Met">
                    <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                </svg>
            );
        case "unknown":
            return (
                <svg className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" aria-label="Can't check">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m0 3.75h.008M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
            );
        case "manual":
            return (
                <svg className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-label="Check yourself">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
            );
        case "unmet":
            return <span className="block w-3 h-3 m-px rounded-full border-2 border-slate-300 dark:border-slate-600" aria-label="Not met" />;
        case "required":
            return <span className="block w-1.5 h-1.5 m-1 rounded-full bg-slate-300 dark:bg-slate-600" />;
    }
}

function LeafIcon({ item }: { item: RequirementLeaf }) {
    if (item.kind === "class") return <UserGroupBadgeIcon className="w-3.5 h-3.5" />;
    if (item.kind === "metric") return <MetricIcon metricKey={item.key} className="w-3.5 h-3.5" />;
    return null;
}

function Leaf({ item }: { item: RequirementLeaf }) {
    const muted = item.state === "met";
    if (item.kind === "manual") {
        return (
            <li className="flex items-start gap-2 text-xs">
                <span className="mt-0.5 shrink-0">
                    <StateIcon state={item.state} />
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                    {item.label}
                    {item.state === "manual" && (
                        <span className="ml-1.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400 whitespace-nowrap">Check yourself</span>
                    )}
                </span>
            </li>
        );
    }
    return (
        <li className="flex items-start gap-2 text-xs">
            <span className="mt-0.5 shrink-0">
                <StateIcon state={item.state} />
            </span>
            <span className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 ${muted ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-300"}`}>
                <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
                    <LeafIcon item={item} />
                    <span className="font-medium">{item.label}</span>
                </span>
                <span className="font-semibold">{item.requiredText}</span>
                {item.state === "unmet" && item.remainingText && (
                    <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">{item.remainingText}</span>
                )}
                {item.state === "unknown" && (
                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">Can't check</span>
                )}
            </span>
        </li>
    );
}

function Items({ items }: { items: RequirementItem[] }) {
    return (
        <ul className="space-y-1.5">
            {items.map((item) =>
                item.kind === "any_of" ? (
                    <li key={item.key} className="flex items-start gap-2 text-xs">
                        <span className="mt-0.5 shrink-0">
                            <StateIcon state={item.state} />
                        </span>
                        <div className="flex-1 min-w-0 space-y-1.5">
                            <span className="font-medium text-slate-400 dark:text-slate-500">One of:</span>
                            <div className="pl-2.5 border-l-2 border-slate-200 dark:border-slate-700 space-y-1.5">
                                {item.options.map((option, i) => (
                                    <Fragment key={i}>
                                        {i > 0 && (
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">or</div>
                                        )}
                                        {option.length > 0 ? (
                                            <Items items={option} />
                                        ) : (
                                            <span className="text-slate-400 dark:text-slate-500">Nothing</span>
                                        )}
                                    </Fragment>
                                ))}
                            </div>
                        </div>
                    </li>
                ) : (
                    <Leaf key={item.key + item.label} item={item} />
                )
            )}
        </ul>
    );
}

export function RequirementChecklist({ items, emptyText }: { items: RequirementItem[]; emptyText?: string }) {
    if (items.length === 0) {
        return emptyText ? <p className="text-xs text-slate-400 dark:text-slate-500">{emptyText}</p> : null;
    }
    return <Items items={items} />;
}
