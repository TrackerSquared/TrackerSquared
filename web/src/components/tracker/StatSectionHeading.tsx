import type { ReactNode } from "react";

// Full class names so Tailwind can find them.
const TONES = {
  blue: "bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 border-blue-100/80 dark:border-blue-900/40",
  amber: "bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-100/80 dark:border-amber-900/40",
  purple: "bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400 border-purple-100/80 dark:border-purple-900/40",
  slate: "bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/80 dark:border-slate-700/60",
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
export function StatSectionHeading({ title, icon, tone = "blue", note, trailing, as: Heading = "h2" }: StatSectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-1">
      <div className="flex items-center gap-2 min-w-0">
        {icon && (
          <span className={`w-5 h-5 rounded-md border shadow-2xs flex items-center justify-center shrink-0 [&>svg]:w-3 [&>svg]:h-3 ${TONES[tone]}`}>
            {icon}
          </span>
        )}
        <Heading className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider whitespace-nowrap">{title}</Heading>
        {note && <span className="text-xs text-slate-400 dark:text-slate-500 hidden md:inline whitespace-nowrap">{note}</span>}
      </div>
      <div className="h-px bg-slate-200/80 dark:bg-slate-800 flex-1 min-w-8" />
      {trailing && <div className="flex items-center gap-2 shrink-0">{trailing}</div>}
    </div>
  );
}
