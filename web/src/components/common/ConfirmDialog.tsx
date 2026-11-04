import { useEffect, useId, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useDelayedFlag } from "../../hooks/useDelayedFlag";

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
// action is already running.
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
    const titleId = useId();
    const showBusy = useDelayedFlag(busy);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !busy) {
                e.preventDefault();
                onCancel();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [isOpen, busy, onCancel]);

    const isDanger = tone === "danger";

    return (
        <AnimatePresence>
            {isOpen && (
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
                    onClick={() => !busy && onCancel()}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.15 }}
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden"
                    >
                        <div className="p-6 space-y-4">
                            <div
                                className={`flex items-center gap-3 ${
                                    isDanger ? "text-red-600 dark:text-red-400" : "text-blue-600 dark:text-blue-400"
                                }`}
                            >
                                <div
                                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                                        isDanger
                                            ? "bg-red-50 dark:bg-red-950/50 border-red-100 dark:border-red-900/50"
                                            : "bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50"
                                    }`}
                                >
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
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
                                </div>
                                <div>
                                    <h3 id={titleId} className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                                        {title}
                                    </h3>
                                    {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
                                </div>
                            </div>

                            {children}

                            <div className="flex items-center justify-end gap-2.5 pt-2">
                                <button
                                    type="button"
                                    onClick={onCancel}
                                    disabled={busy}
                                    className="px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={onConfirm}
                                    disabled={busy || confirmDisabled}
                                    autoFocus
                                    className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 ${
                                        isDanger ? "bg-red-600 hover:bg-red-700" : "bg-blue-600 hover:bg-blue-700"
                                    }`}
                                >
                                    {showBusy && (
                                        <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
                                            />
                                        </svg>
                                    )}
                                    <span>{showBusy && busyLabel ? busyLabel : confirmLabel}</span>
                                </button>
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
