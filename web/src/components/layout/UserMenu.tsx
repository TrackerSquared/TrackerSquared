import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { useLogout } from "../../hooks/useLogout";
import { NAV_ROOT_STATE } from "../../utils/navigationOrigins";
import { Button } from "../ui/Button";
import { ACCOUNT_SETTINGS_PATH, UserInitial } from "./UserInitial";

const MENU_WIDTH = 200;

const ITEM_CLASS =
  "w-full block px-3 py-1.5 text-xs text-left text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer";

// The signed-in user's button in the navbar: who's signed in, a way to the
// account settings, and Sign out. Portalled like the other menus, so the
// sticky header can't clip it.
export function UserMenu() {
  const { data: me } = useQuery(queries.auth.me());
  const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(MENU_WIDTH, "right");
  const { logOut, busy } = useLogout();

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Account"
        title={me ? `Signed in as ${me.username}` : "Account"}
        className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
          isOpen ? "bg-blue-50 dark:bg-blue-950/70" : "hover:bg-slate-100 dark:hover:bg-slate-800"
        }`}
      >
        <UserInitial username={me?.username} />
      </button>

      {position &&
        createPortal(
          <motion.div
            ref={panelRef}
            role="menu"
            aria-label="Account"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            style={{ position: "fixed", top: position.top, left: position.left, width: MENU_WIDTH }}
            className="z-[60] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1"
          >
            <div className="px-3 py-2">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Signed in as</p>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{me?.username ?? "…"}</p>
            </div>
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <Link role="menuitem" to={ACCOUNT_SETTINGS_PATH} state={NAV_ROOT_STATE} onClick={close} className={ITEM_CLASS}>
              Account settings
            </Link>
            <button role="menuitem" type="button" onClick={logOut} disabled={busy} className={ITEM_CLASS}>
              {busy ? "Signing out…" : "Sign out"}
            </button>
          </motion.div>,
          document.body
        )}
    </>
  );
}

// The same, at the foot of the mobile menu, where there's room to show it all.
export function MobileAccountSection() {
  const { data: me } = useQuery(queries.auth.me());
  const { logOut, busy } = useLogout();

  return (
    <div className="mt-2 pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
      <UserInitial username={me?.username} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{me?.username ?? "…"}</p>
        <Link to={ACCOUNT_SETTINGS_PATH} state={NAV_ROOT_STATE} className="text-xs text-blue-600 dark:text-blue-400 hover:underline">
          Account settings
        </Link>
      </div>
      <Button size="sm" onClick={logOut} busy={busy}>
        Sign out
      </Button>
    </div>
  );
}
