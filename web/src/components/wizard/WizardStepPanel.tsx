import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AnimatedHeight } from "../common/AnimatedHeight";

// Each step slides in from the side it's travelling towards: forward from the
// right, back from the left. `dir` is +1 forward, -1 back.
const STEP_VARIANTS = {
    enter: (dir: number) => ({ opacity: 0, x: dir * 24 }),
    center: { opacity: 1, x: 0 },
    exit: (dir: number) => ({ opacity: 0, x: dir * -24 }),
};

interface WizardStepPanelProps {
    // Changing it swaps the content with a slide.
    stepKey: string;
    // +1 when moving forward, -1 when going back.
    direction: number;
    className?: string;
    children: ReactNode;
}

// The body of a wizard: the current step's content, which grows or shrinks to
// each step's height instead of jumping, and slides between steps.
export function WizardStepPanel({ stepKey, direction, className = "space-y-4", children }: WizardStepPanelProps) {
    return (
        <AnimatedHeight>
            <AnimatePresence mode="wait" initial={false} custom={direction}>
                <motion.div
                    key={stepKey}
                    custom={direction}
                    variants={STEP_VARIANTS}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className={className}
                >
                    {children}
                </motion.div>
            </AnimatePresence>
        </AnimatedHeight>
    );
}
