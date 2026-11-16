import type { ReactNode } from "react";
import { Card } from "./Card";
import { Skeleton } from "./Skeleton";

// The same value colours as the dashboard's stat cards.
const TONE_VALUE = {
  default: "text-fg",
  good: "text-success-fg",
  warn: "text-stale-fg",
  bad: "text-danger-fg",
};

export interface StatCardProps {
  label: string;
  // A small icon before the label, e.g. to match a key used further down.
  icon?: ReactNode;
  value: ReactNode;
  // A line under the value; left out when there's nothing worth saying.
  detail?: ReactNode;
  tone?: keyof typeof TONE_VALUE;
  title?: string;
  // Makes the card a toggle button, e.g. to filter the table.
  onClick?: () => void;
  isPressed?: boolean;
  // The value isn't known yet: shows a placeholder the same size, under the real label.
  isLoading?: boolean;
}

// A key figure at the top of a page: label, value and an optional detail
// line. With onClick it becomes a toggle, e.g. a filter on the list below.
export function StatCard({ label, icon, value, detail, tone = "default", title, onClick, isPressed, isLoading = false }: StatCardProps) {
  const body = (
    <>
      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle min-w-0">
        {icon && <span className="shrink-0 flex [&>svg]:w-3.5 [&>svg]:h-3.5">{icon}</span>}
        <span className="truncate">{label}</span>
      </span>
      {isLoading ? (
        // text-xl is 28px tall.
        <Skeleton className="mt-0.5 h-7 w-20" />
      ) : (
        <span className={`block mt-0.5 text-xl font-black tracking-tight tabular-nums truncate ${TONE_VALUE[tone]}`}>
          {value}
        </span>
      )}
      {detail && !isLoading && <span className="block text-[11px] text-fg-muted truncate">{detail}</span>}
    </>
  );
  if (!onClick || isLoading) {
    return (
      <Card className="p-3 min-w-0" title={title}>
        {body}
      </Card>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isPressed}
      title={title}
      className={`min-w-0 text-left p-3 rounded-2xl bg-surface border shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
        isPressed
          ? "border-focus ring-1 ring-focus/40"
          : "border-line hover:border-accent-line"
      }`}
    >
      {body}
    </button>
  );
}
