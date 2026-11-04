import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "motion/react";

// Smoothly animates its height to fit its content as the content changes.
// Overflow is only clipped while animating, so dropdowns and popovers inside
// aren't cut off the rest of the time.
export function AnimatedHeight({ children, className = "" }: { children: ReactNode; className?: string }) {
    const innerRef = useRef<HTMLDivElement>(null);
    const [height, setHeight] = useState<number | "auto">("auto");
    const [animating, setAnimating] = useState(false);

    useLayoutEffect(() => {
        const el = innerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    return (
        <motion.div
            className={className}
            initial={false}
            animate={{ height }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            style={{ overflow: animating ? "hidden" : "visible" }}
            onAnimationStart={() => setAnimating(true)}
            onAnimationComplete={() => setAnimating(false)}
        >
            <div ref={innerRef}>{children}</div>
        </motion.div>
    );
}
