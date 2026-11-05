import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { iconButtonClass } from "../ui/buttonStyles";

const MENU_WIDTH = 160;

const ITEM_CLASS =
  "w-full block px-3 py-1.5 text-xs text-left text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer";
const DISABLED_ITEM_CLASS = "w-full block px-3 py-1.5 text-xs text-left text-slate-400 dark:text-slate-600 cursor-not-allowed";

interface TrackersRowMenuProps {
  trackerName: string;
  detailPath: string;
  // The tracker's Pathways page, or null when it isn't in the dataset.
  pathwayPath: string | null;
  onEdit: () => void;
  onDelete: () => void;
}

// A row's "more" menu: plain text items, portalled so the table's overflow
// doesn't clip it.
export function TrackersRowMenu({ trackerName, detailPath, pathwayPath, onEdit, onDelete }: TrackersRowMenuProps) {
  const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(MENU_WIDTH, "right");

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`More actions for ${trackerName}`}
        title="More actions"
        className={iconButtonClass("ghost", "sm")}
      >
        <svg fill="currentColor" viewBox="0 0 20 20" aria-hidden>
          <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
        </svg>
      </button>

      {position &&
        createPortal(
          <motion.div
            ref={panelRef}
            role="menu"
            aria-label={`Actions for ${trackerName}`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            style={{ position: "fixed", top: position.top, left: position.left, width: MENU_WIDTH }}
            className="z-[60] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1"
          >
            <Link role="menuitem" to={detailPath} onClick={close} className={ITEM_CLASS}>
              Open
            </Link>
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                close();
                onEdit();
              }}
              className={ITEM_CLASS}
            >
              Edit
            </button>
            {pathwayPath ? (
              <Link role="menuitem" to={pathwayPath} onClick={close} className={ITEM_CLASS}>
                Pathways
              </Link>
            ) : (
              <span role="menuitem" aria-disabled="true" title="Not in the Pathways dataset" className={DISABLED_ITEM_CLASS}>
                Pathways
              </span>
            )}
            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
            <button
              role="menuitem"
              type="button"
              onClick={() => {
                close();
                onDelete();
              }}
              className="w-full block px-3 py-1.5 text-xs text-left text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              Delete
            </button>
          </motion.div>,
          document.body
        )}
    </>
  );
}
