import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Card } from "../ui/Card"

interface DashboardTileProps {
  title: ReactNode;
  // A 16px icon before the title.
  icon?: ReactNode;
  iconClassName?: string;
  // Shown right after the title, e.g. a count.
  badge?: ReactNode;
  // Small controls at the right of the header, e.g. a metric toggle.
  actions?: ReactNode;
  // "View all"-style link at the right of the header: to a page, or opening
  // something on this one, such as a drawer.
  link?: { to: string; label: string } | { onClick: () => void; label: string };
  children: ReactNode;
  // For a body that lays itself out edge to edge, such as a list.
  flush?: boolean;
}

const LINK_CLASS = "text-xs font-semibold text-accent-fg hover:underline whitespace-nowrap";

// The card most dashboard widgets sit in. It fills its grid cell and keeps the
// header in place. The body never scrolls: widgets size what they show to fit
// the tile (see widgetSize.ts), and anything past the edge is clipped.
export function DashboardTile({ title, icon, iconClassName = "text-accent-fg", badge, actions, link, children, flush = false }: DashboardTileProps) {
  return (
    <Card as="section" className="@container h-full min-h-0 flex flex-col overflow-hidden">
      <header className="shrink-0 flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5 border-b border-line-subtle">
        <div className="flex items-center gap-2 min-w-0">
          {icon && <span className={`shrink-0 flex items-center ${iconClassName} [&>svg]:w-4 [&>svg]:h-4`}>{icon}</span>}
          <h2 className="text-sm font-bold text-fg tracking-tight truncate">{title}</h2>
          {badge}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions}
          {link &&
            ("to" in link ? (
              <Link to={link.to} className={LINK_CLASS}>
                {link.label} →
              </Link>
            ) : (
              <button type="button" onClick={link.onClick} className={`${LINK_CLASS} cursor-pointer`}>
                {link.label} →
              </button>
            ))}
        </div>
      </header>
      <div className={`flex-1 min-h-0 overflow-hidden ${flush ? "" : "px-4 py-3"}`}>{children}</div>
    </Card>
  );
}
