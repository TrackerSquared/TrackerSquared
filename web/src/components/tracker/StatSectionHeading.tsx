import type { ReactNode } from "react";

const TONES = {
  accent: "bg-accent-soft text-accent-fg border-accent-line",
  // In the --tone around the heading, e.g. a metric's colour.
  tinted: "bg-tone-soft text-tone-fg border-tone-line",
  neutral: "bg-well text-fg-muted border-line-strong",
} as const;

interface StatSectionHeadingProps {
  title: ReactNode;
  // A plain icon, drawn at 12px inside a small tinted tile.
  icon?: ReactNode;
  tone?: keyof typeof TONES;
  // Quiet text right after the title, e.g. the date range shown.
  note?: ReactNode;
  // After the divider line: a count, or the section's controls.
  trailing?: ReactNode;
  // h2 for a section of the page, h3 for a part of one.
  as?: "h2" | "h3";
}

// The heading above each stats section on the tracker page: icon, label, then
// a line to the far edge, with any count or controls at the end of it.
export function StatSectionHeading({ title, icon, tone = "accent", note, trailing, as: Heading = "h2" }: StatSectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
      <div className="flex items-center gap-2 min-w-0">
        {icon && (
          <span className={`w-5 h-5 rounded-md border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-3 [&>svg]:h-3 ${TONES[tone]}`}>
            {icon}
          </span>
        )}
        <Heading className="text-xs font-bold text-fg-muted uppercase tracking-wider whitespace-nowrap">{title}</Heading>
        {note && <span className="text-xs text-fg-subtle hidden md:inline whitespace-nowrap">{note}</span>}
      </div>
      <div className="h-px bg-track flex-1 min-w-8" />
      {trailing && <div className="flex items-center gap-2 shrink-0">{trailing}</div>}
    </div>
  );
}
