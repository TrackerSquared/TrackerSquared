import type { Variants } from "motion/react";

/**
 * Spring configurations for interactive & layout transitions
 */
export const springTransition = {
  type: "spring" as const,
  stiffness: 380,
  damping: 28,
};

export const gentleSpring = {
  type: "spring" as const,
  stiffness: 260,
  damping: 24,
};

export const snappySpring = {
  type: "spring" as const,
  stiffness: 450,
  damping: 32,
};

/**
 * Rail variants: expands horizontally with scaleX & opacity
 */
export const railVariants: Variants = {
  hidden: {
    scaleX: 0,
    opacity: 0,
    originX: 0,
  },
  visible: {
    scaleX: 1,
    opacity: 1,
    transition: {
      type: "spring",
      stiffness: 160,
      damping: 22,
      duration: 0.8,
    },
  },
};

/**
 * Stagger container for month markers and timeline ticks
 */
export const timelineTicksContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.1,
    },
  },
};

export const tickItemVariants: Variants = {
  hidden: { opacity: 0, y: -6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 300, damping: 24 },
  },
};

/**
 * Container variants for staggered entrance of cards
 */
export const eventContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.18,
    },
  },
};

/**
 * Stem variants: grows vertically toward rail
 */
export const stemVariants: Variants = {
  hidden: (position: "above" | "below") => ({
    opacity: 0,
    scaleY: 0,
    originY: position === "above" ? 1 : 0,
  }),
  visible: {
    opacity: 1,
    scaleY: 1,
    transition: {
      type: "spring",
      stiffness: 320,
      damping: 26,
    },
  },
};

/**
 * Card branch variants: slides and scales into view with spring physics
 */
export const cardBranchVariants: Variants = {
  hidden: (position: "above" | "below") => ({
    opacity: 0,
    y: position === "above" ? 28 : -28,
    scale: 0.88,
  }),
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: springTransition,
  },
  exit: (position: "above" | "below") => ({
    opacity: 0,
    y: position === "above" ? 16 : -16,
    scale: 0.9,
    transition: { duration: 0.15 },
  }),
};

/**
 * Node point on the central spine
 */
export const nodePointVariants: Variants = {
  hidden: { scale: 0, opacity: 0 },
  visible: {
    scale: 1,
    opacity: 1,
    transition: {
      type: "spring",
      stiffness: 500,
      damping: 25,
    },
  },
  hover: {
    scale: 1.35,
    transition: { type: "spring", stiffness: 400, damping: 15 },
  },
};

/**
 * Filter bar chip / pill interactive springs
 */
export const filterButtonVariants: Variants = {
  rest: { scale: 1 },
  hover: { scale: 1.04 },
  tap: { scale: 0.96 },
};

/**
 * Expanded detail card spring animation
 */
export const expandedCardVariants: Variants = {
  hidden: {
    opacity: 0,
    scale: 0.92,
    y: 8,
  },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: snappySpring,
  },
  exit: {
    opacity: 0,
    scale: 0.92,
    y: 8,
    transition: { duration: 0.15 },
  },
};

/**
 * Beacon pulse animation for the "Now" / "Today" marker
 */
export const beaconPulseVariants: Variants = {
  initial: { scale: 1, opacity: 0.9 },
  animate: {
    scale: [1, 1.8, 1],
    opacity: [0.9, 0, 0.9],
    transition: {
      duration: 2.2,
      repeat: Infinity,
      ease: "easeInOut",
    },
  },
};

export function getEventBadgeInfo(type: string) {
  switch (type) {
    case "promotion":
      return {
        label: "Promotion",
        bgClass: "bg-success/10 text-success-fg border-success/20",
        nodeClass: "bg-success ring-success/30",
        stemGradient: "from-success/50 to-track",
      };
    case "demotion":
      return {
        label: "Demotion",
        bgClass: "bg-danger/10 text-danger-fg border-danger/20",
        nodeClass: "bg-danger ring-danger/30",
        stemGradient: "from-danger/50 to-track",
      };
    case "milestone":
      return {
        label: "Milestone",
        bgClass: "tone-milestone bg-tone/10 text-tone-fg border-tone/20",
        nodeClass: "tone-milestone bg-tone ring-tone/30",
        stemGradient: "tone-milestone from-tone/50 to-track",
      };
    case "join":
      return {
        label: "Joined Fleet",
        bgClass: "tone-join bg-tone/10 text-tone-fg border-tone/20",
        nodeClass: "tone-join bg-tone ring-tone/30",
        stemGradient: "tone-join from-tone/50 to-track",
      };
    default:
      return {
        label: "Placement",
        bgClass: "tone-rank bg-tone/10 text-tone-fg border-tone/20",
        nodeClass: "tone-rank bg-tone ring-tone/30",
        stemGradient: "tone-rank from-tone/50 to-track",
      };
  }
}
