import { AnimatePresence, motion } from "motion/react";

export interface WizardStep<Id extends string> {
    id: Id;
    label: string;
}

interface StepIndicatorProps<Id extends string> {
    steps: WizardStep<Id>[];
    current: Id;
    // Steps before the current one can be revisited.
    onSelect: (id: Id) => void;
    // Steps that show as done but can't be revisited, like an account that's
    // already been created.
    locked?: readonly Id[];
}

const SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;

// Numbered steps across the top of a wizard, joined by short fixed-length
// lines. Steps can come and go (choosing a different tracker adds or removes
// the API and Userscript steps); those animate in and out, and the rest
// slide over.
export function StepIndicator<Id extends string>({ steps, current, onSelect, locked = [] }: StepIndicatorProps<Id>) {
    const currentIndex = steps.findIndex((s) => s.id === current);

    return (
        <ol className="flex items-center justify-center flex-wrap gap-y-2">
            <AnimatePresence initial={false} mode="popLayout">
                {steps.map((step, i) => {
                    const isCurrent = i === currentIndex;
                    const isDone = i < currentIndex;
                    const canSelect = isDone && !locked.includes(step.id);
                    return (
                        <motion.li
                            key={step.id}
                            layout
                            initial={{ opacity: 0, scale: 0.8 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.8 }}
                            transition={SPRING}
                            className="flex items-center"
                        >
                            {i > 0 && (
                                <span
                                    aria-hidden
                                    className={`w-8 h-px mx-2 transition-colors ${
                                        isDone || isCurrent ? "bg-blue-400 dark:bg-blue-600" : "bg-slate-200 dark:bg-slate-700"
                                    }`}
                                />
                            )}
                            <button
                                type="button"
                                onClick={() => onSelect(step.id)}
                                disabled={!canSelect}
                                aria-current={isCurrent ? "step" : undefined}
                                className={`flex items-center gap-2 px-1.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-colors ${
                                    canSelect ? "cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800" : "cursor-default"
                                } ${
                                    isCurrent
                                        ? "text-blue-600 dark:text-blue-400"
                                        : isDone
                                        ? "text-slate-700 dark:text-slate-300"
                                        : "text-slate-400 dark:text-slate-500"
                                }`}
                            >
                                <span
                                    className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] shrink-0 transition-colors ${
                                        isCurrent
                                            ? "bg-blue-600 text-white shadow-xs"
                                            : isDone
                                            ? "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300"
                                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                                    }`}
                                >
                                    {isDone ? "✓" : i + 1}
                                </span>
                                <span className="hidden sm:inline">{step.label}</span>
                            </button>
                        </motion.li>
                    );
                })}
            </AnimatePresence>
        </ol>
    );
}
