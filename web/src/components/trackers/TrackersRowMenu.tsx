import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { iconButtonClass } from "../ui/buttonStyles";
import { MenuDisabledItem, MenuDivider, MenuItem, MenuLinkItem, MenuPanel } from "../common/MenuPanel";

const MENU_WIDTH = 160;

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

      {position && (
        <MenuPanel position={position} panelRef={panelRef} onClose={close} width={MENU_WIDTH} label={`Actions for ${trackerName}`}>
          <MenuLinkItem to={detailPath}>Open</MenuLinkItem>
          <MenuItem onSelect={onEdit}>Edit</MenuItem>
          {pathwayPath ? (
            <MenuLinkItem to={pathwayPath}>Pathways</MenuLinkItem>
          ) : (
            <MenuDisabledItem title="Not in the Pathways dataset">Pathways</MenuDisabledItem>
          )}
          <MenuDivider />
          <MenuItem tone="danger" onSelect={onDelete}>
            Delete
          </MenuItem>
        </MenuPanel>
      )}
    </>
  );
}
