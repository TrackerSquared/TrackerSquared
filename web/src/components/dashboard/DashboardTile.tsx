import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface DashboardTileProps {
  title: ReactNode;
  // A 16px icon before the title.
  icon?: ReactNode;
  iconClassName?: string;
  // Shown right after the title, e.g. a count.
  badge?: ReactNode;
  // Small controls at the right of the header, e.g. a metric toggle.
  actions?: ReactNode;
  // "View all"-style link at the right of the header.
  link?: { to: string; label: string };
  children: ReactNode;
  // For a body that lays itself out edge to edge, such as a list.
  flush?: boolean;
}

// The card most dashboard widgets sit in. It fills its grid cell, keeps the
// header in place and scrolls the body if it doesn't fit the tile's height.
export function DashboardTile({ title, icon, iconClassName = "text-blue-600 dark:text-blue-400", badge, actions, link, children, flush = false }: DashboardTileProps) {
  return (
    <section className="@container h-full min-h-0 flex flex-col bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <header className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {icon && <span className={`shrink-0 flex items-center ${iconClassName} [&>svg]:w-4 [&>svg]:h-4`}>{icon}</span>}
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">{title}</h2>
          {badge}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions}
          {link && (
            <Link to={link.to} className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap">
              {link.label} →
            </Link>
          )}
        </div>
      </header>
      <div className={`flex-1 min-h-0 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--color-slate-300)_transparent] dark:[scrollbar-color:var(--color-slate-700)_transparent] ${flush ? "" : "px-4 py-3"}`}>{children}</div>
    </section>
  );
}
