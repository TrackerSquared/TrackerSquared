import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { useAnchoredPopover } from "../../hooks/useAnchoredPopover";
import { useNow } from "../../hooks/useNow";
import { formatLength } from "../../utils/duration";
import { ClockIcon } from "../ui/icons";

const PANEL_WIDTH = 280;

interface StepWaitButtonProps {
    // How many requests the server makes to the tracker.
    steps: number;
    // When the running request started (Date.now()), or null when idle.
    runningSince: number | null;
}

// A clock beside a button that runs a multi-step definition on the server.
// Clicking it explains the wait: the server spaces requests to one tracker
// apart. While a request runs the clock is highlighted and the panel counts up.
// Shows nothing for one step, or when the wait would be too short to notice.
export function StepWaitButton({ steps, runningSince }: StepWaitButtonProps) {
    const { data: info } = useQuery(queries.system.info());
    const { isOpen, toggle, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "right", "above");
    if (!info) return null;
    const spacingSeconds = info.host_rate_limit_ms / 1000;
    const estimateSeconds = (steps - 1) * spacingSeconds;
    if (steps < 2 || estimateSeconds < 2) return null;

    const running = runningSince !== null;
    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={toggle}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                aria-label="Why this takes a while"
                title={`Takes about ${formatLength(estimateSeconds)}: click for why`}
                className={`inline-flex items-center justify-center shrink-0 rounded-md p-1 hover:bg-muted transition-colors cursor-pointer ${
                    running ? "text-accent-fg animate-pulse" : "text-fg-muted"
                }`}
            >
                <ClockIcon className="w-4 h-4" />
            </button>
            {position &&
                createPortal(
                    // The outer box sits on the button's top edge and lifts the
                    // panel by its own height; motion owns the inner transform.
                    <div
                        style={{ position: "fixed", top: position.top, left: position.left, width: PANEL_WIDTH, transform: "translateY(-100%)" }}
                        className="z-[60]"
                    >
                        <motion.div
                            ref={panelRef}
                            role="dialog"
                            aria-label="Why this takes a while"
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.12 }}
                            className="rounded-xl bg-surface border border-line shadow-xl p-3 space-y-1.5 text-xs text-fg-secondary"
                        >
                            <p>
                                This tracker takes {steps} requests, and the server spaces requests to one tracker{" "}
                                {formatLength(spacingSeconds)} apart, so testing or saving takes about {formatLength(estimateSeconds)}.
                            </p>
                            {running && <Elapsed since={runningSince} />}
                        </motion.div>
                    </div>,
                    document.body
                )}
        </>
    );
}

// Split out so the clock only ticks while the panel is open on a running request.
function Elapsed({ since }: { since: number }) {
    const now = useNow(1000);
    return <p className="font-semibold text-accent-fg">Waiting on the tracker: {formatLength(Math.max(0, (now - since) / 1000))} so far.</p>;
}
