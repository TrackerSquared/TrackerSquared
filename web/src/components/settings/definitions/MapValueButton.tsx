import { useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import { useAnchoredPopover } from "../../../hooks/useAnchoredPopover";
import { CheckIcon, PlusIcon, XIcon } from "../../ui/icons";
import type { MapTarget, TargetOption } from "./responseMapping";

const PANEL_WIDTH = 320;
const GROUPS: TargetOption["group"][] = ["Fields", "Custom metrics", "Events", "Exports"];

interface MapValueButtonProps {
    // The value's gjson path.
    path: string;
    options: TargetOption[];
    onPick: (target: MapTarget, mode: "replace" | "add") => void;
    // Stops target reading this value.
    onUnlink: (target: MapTarget) => void;
}

// A small "Use" button beside a value in the response, shown on hover (always
// on touch screens). It opens a list of the step's fields; picking one fills
// that field with the value's path.
export function MapValueButton({ path, options, onPick, onUnlink }: MapValueButtonProps) {
    // Opens upwards for values low on the screen, so the list isn't cut off.
    const [side, setSide] = useState<"below" | "above">("below");
    const { isOpen, toggle, close, position, buttonRef, panelRef } = useAnchoredPopover(PANEL_WIDTH, "left", side);
    // The form keeps several paths as one comma-separated text, so a path with
    // a comma in it can't be stored.
    const storable = !path.includes(",");

    const pick = (target: MapTarget, mode: "replace" | "add") => {
        close();
        onPick(target, mode);
    };
    const unlink = (target: MapTarget) => {
        close();
        onUnlink(target);
    };

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                onClick={() => {
                    const rect = buttonRef.current?.getBoundingClientRect();
                    setSide(rect && rect.bottom > window.innerHeight * 0.55 ? "above" : "below");
                    toggle();
                }}
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                title={`Use ${path} for a field`}
                className="font-sans text-3xs font-semibold px-1.5 rounded border border-line-strong bg-surface text-fg-muted hover:text-accent-fg hover:border-accent-line cursor-pointer opacity-0 group-hover/leaf:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
            >
                Use
            </button>
            {position &&
                createPortal(
                    <div
                        style={{
                            position: "fixed",
                            top: position.top,
                            left: position.left,
                            width: PANEL_WIDTH,
                            transform: side === "above" ? "translateY(-100%)" : undefined,
                        }}
                        className="z-[60]"
                    >
                        <motion.div
                            ref={panelRef}
                            role="dialog"
                            aria-label={`Use ${path} for`}
                            initial={{ opacity: 0, y: side === "above" ? 4 : -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.12 }}
                            className="rounded-xl bg-surface border border-line shadow-xl py-1 max-h-[60vh] overflow-y-auto"
                        >
                            <div className="px-3 pt-1.5 pb-2 border-b border-line-subtle">
                                <div className="text-3xs font-bold text-fg-subtle uppercase tracking-wider">Use this value for</div>
                                <div className="font-mono text-2xs text-fg-secondary break-all">{path}</div>
                            </div>
                            {!storable ? (
                                <p className="px-3 py-2 text-xs text-fg-muted">
                                    This key has a comma in it, and the editor separates paths with commas, so it can't be used.
                                </p>
                            ) : (
                                GROUPS.map((group) => {
                                    const inGroup = options.filter((o) => o.group === group);
                                    if (inGroup.length === 0) return null;
                                    return (
                                        <div key={group} className="py-1">
                                            <div className="px-3 py-1 text-3xs font-bold text-fg-subtle uppercase tracking-wider">{group}</div>
                                            {inGroup.map((option, i) => (
                                                <TargetRow key={i} option={option} path={path} onPick={pick} onUnlink={unlink} />
                                            ))}
                                        </div>
                                    );
                                })
                            )}
                        </motion.div>
                    </div>,
                    document.body,
                )}
        </>
    );
}

interface TargetRowProps {
    option: TargetOption;
    path: string;
    onPick: (target: MapTarget, mode: "replace" | "add") => void;
    onUnlink: (target: MapTarget) => void;
}

function TargetRow({ option, path, onPick, onUnlink }: TargetRowProps) {
    const already = option.paths.includes(path);
    const current = option.paths.join(", ");
    return (
        <div className="flex items-center gap-1 px-1.5">
            <button
                type="button"
                disabled={already}
                onClick={() => onPick(option.target, "replace")}
                title={already ? "Already reads this value" : current ? `Replace ${current}` : undefined}
                className="flex-1 min-w-0 flex items-center gap-2 px-1.5 py-1 rounded-lg text-left text-xs text-fg-secondary hover:bg-muted disabled:hover:bg-transparent disabled:cursor-default cursor-pointer"
            >
                <span className="truncate">{option.label}</span>
                {already ? (
                    <CheckIcon className="w-3.5 h-3.5 shrink-0 text-success-fg" />
                ) : (
                    current && <span className="ml-auto truncate font-mono text-3xs text-fg-subtle max-w-[45%]">{current}</span>
                )}
            </button>
            {already && (
                <button
                    type="button"
                    onClick={() => onUnlink(option.target)}
                    title={`Stop ${option.label} reading this value`}
                    aria-label={`Stop ${option.label} reading this value`}
                    className="shrink-0 p-1 rounded-lg text-fg-muted hover:text-danger-fg hover:bg-muted cursor-pointer"
                >
                    <XIcon className="w-3.5 h-3.5" />
                </button>
            )}
            {option.summable && current && !already && (
                <button
                    type="button"
                    onClick={() => onPick(option.target, "add")}
                    title={`Add to ${current}: the server sums them`}
                    aria-label={`Add to ${option.label}`}
                    className="shrink-0 p-1 rounded-lg text-fg-muted hover:text-accent-fg hover:bg-muted cursor-pointer"
                >
                    <PlusIcon className="w-3.5 h-3.5" />
                </button>
            )}
        </div>
    );
}
