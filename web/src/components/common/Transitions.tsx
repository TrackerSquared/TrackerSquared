// Small transitions for swapping and showing content, sharing one feel: short,
// easing out like the app's CSS animations. MotionConfig in App.tsx turns them
// off for anyone who asks for reduced motion.
import { useId, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";

const EASE = [0.16, 1, 0.3, 1] as const;

const SLIDE_VARIANTS = {
    enter: (dir: number) => ({ opacity: 0, x: dir * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: dir * -24 }),
};

// Swaps its content when swapKey changes, sliding the way it's going: +1 in
// from the right (going into something), -1 in from the left (coming back).
export function SlideSwap({ swapKey, direction, children }: { swapKey: string; direction: number; children: ReactNode }) {
    return (
        <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
                key={swapKey}
                custom={direction}
                variants={SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.18, ease: EASE }}
            >
                {children}
            </motion.div>
        </AnimatePresence>
    );
}

// Swaps its content with a quick fade when swapKey changes.
export function FadeSwap({ swapKey, className, children }: { swapKey: string; className?: string; children: ReactNode }) {
    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.div
                key={swapKey}
                className={className}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12, ease: EASE }}
            >
                {children}
            </motion.div>
        </AnimatePresence>
    );
}

// Opens and closes by height instead of pushing what's below in one frame.
// Spacing goes inside (pad), so it opens and closes with the content. It only
// clips while moving, so focus rings inside aren't cut off.
export function Collapse({ show, pad = "", children }: { show: boolean; pad?: string; children: ReactNode }) {
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.div
                    initial={{ height: 0, opacity: 0, overflow: "hidden" }}
                    animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
                    exit={{ height: 0, opacity: 0, overflow: "hidden" }}
                    transition={{ duration: 0.2, ease: EASE }}
                >
                    <div className={pad}>{children}</div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

interface SegmentedProps<T extends string> {
    value: T;
    options: readonly (readonly [T, string])[];
    onChange: (value: T) => void;
    "aria-label": string;
    disabled?: boolean;
    size?: "sm" | "md";
}

// A pill of two or three choices whose highlight slides to the one picked.
export function Segmented<T extends string>({ value, options, onChange, "aria-label": label, disabled, size = "md" }: SegmentedProps<T>) {
    // One highlight per pill, so two pills on a page don't share it.
    const highlightId = useId();
    const pad = size === "sm" ? "px-3 py-1 rounded-md" : "px-3 py-1.5 rounded-lg";
    return (
        <div
            role="tablist"
            aria-label={label}
            className={`inline-flex items-center border text-xs font-semibold ${
                size === "sm" ? "p-0.5 rounded-lg bg-muted border-line" : "p-1 rounded-xl bg-muted border-line-strong"
            }`}
        >
            {options.map(([optionValue, optionLabel]) => {
                const selected = optionValue === value;
                return (
                    <button
                        key={optionValue}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => onChange(optionValue)}
                        disabled={disabled}
                        className={`relative ${pad} transition-colors cursor-pointer disabled:cursor-not-allowed ${
                            selected ? "text-fg" : "text-fg-muted hover:text-fg"
                        }`}
                    >
                        {selected && (
                            <motion.span
                                layoutId={highlightId}
                                className={`absolute inset-0 bg-surface shadow-xs ${size === "sm" ? "rounded-md" : "rounded-lg"}`}
                                transition={{ duration: 0.2, ease: EASE }}
                            />
                        )}
                        <span className="relative">{optionLabel}</span>
                    </button>
                );
            })}
        </div>
    );
}
