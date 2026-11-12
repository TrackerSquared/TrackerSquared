import type { ReactNode } from "react";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";
import { Button } from "../ui/Button";
import { Modal } from "./Modal";

interface ConfirmDialogProps {
    isOpen: boolean;
    title: string;
    subtitle?: string;
    children?: ReactNode;
    confirmLabel: string;
    // Shown on the confirm button while `busy`, e.g. "Deleting...".
    busyLabel?: string;
    tone?: "default" | "danger";
    busy?: boolean;
    // Blocks confirming, e.g. when the body explains why it can't go ahead.
    confirmDisabled?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
}

// A centred confirmation modal. Escape and the backdrop cancel, unless the
// action is already running. Built on Modal.
export function ConfirmDialog({
    isOpen,
    title,
    subtitle,
    children,
    confirmLabel,
    busyLabel,
    tone = "default",
    busy = false,
    confirmDisabled = false,
    onConfirm,
    onCancel,
}: ConfirmDialogProps) {
    const showBusy = useDelayedFlag(busy);
    const isDanger = tone === "danger";

    return (
        <Modal
            isOpen={isOpen}
            onClose={onCancel}
            title={title}
            subtitle={subtitle}
            tone={tone}
            locked={busy}
            icon={
                <svg fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                    {isDanger ? (
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                        />
                    ) : (
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z"
                        />
                    )}
                </svg>
            }
        >
            {children}

            <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button onClick={onCancel} disabled={busy}>
                    Cancel
                </Button>
                <Button
                    variant={isDanger ? "danger" : "primary"}
                    onClick={onConfirm}
                    disabled={confirmDisabled}
                    busy={busy}
                    autoFocus
                >
                    {showBusy && busyLabel ? busyLabel : confirmLabel}
                </Button>
            </div>
        </Modal>
    );
}
