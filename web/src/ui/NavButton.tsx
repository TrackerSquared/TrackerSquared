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
        `inline-flex items-center gap-2 px-3.5 py-1.5 text-sm font-medium rounded-lg transition-all duration-150 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
          isActive
            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300 shadow-xs font-semibold"
            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-slate-800/80"
        }`
      }
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {children}
    </NavLink>
  );
}
