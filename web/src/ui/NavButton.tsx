import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { NAV_ROOT_STATE } from "../utils/navigationOrigins";

interface NavButtonProps {
  to: string;
  children: ReactNode;
  icon?: ReactNode;
  end?: boolean;
}

export function NavButton({ to, children, icon, end }: NavButtonProps) {
  return (
    <NavLink
      to={to}
      end={end}
      // A top-level page opened from the navbar has nothing to go back to.
      state={NAV_ROOT_STATE}
      className={({ isActive }) =>
        `inline-flex items-center gap-2 px-3.5 py-1.5 text-sm font-medium rounded-lg transition-all duration-150 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
          isActive
            ? "bg-accent-soft text-accent-strong shadow-xs font-semibold"
            : "text-fg-secondary hover:text-fg hover:bg-muted/80"
        }`
      }
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </NavLink>
  );
}
