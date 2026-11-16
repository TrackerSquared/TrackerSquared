// Colour classes shared by the tracker page's cards and chips.

// A chip that says how things are going rather than which metric it is.
export type StatusTone = "success" | "danger" | "neutral";

export const STATUS_CHIP: Record<StatusTone, string> = {
  success: "bg-success-soft text-success-strong ring-1 ring-success-line",
  danger: "bg-danger-soft text-danger-strong ring-1 ring-danger-line",
  neutral: "bg-muted text-fg-muted",
};

// For elements in a metric's own colour. They need --tone set on them or
// above them (see toneStyle in utils/theme).
export const TONE_CHIP = "bg-tone-soft text-tone-fg ring-1 ring-tone-line";
export const TONE_ICON = "bg-tone-soft text-tone-fg border-tone-line";
