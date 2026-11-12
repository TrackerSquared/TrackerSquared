import { useEffect, useId, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";

interface ModalProps {
    isOpen: boolean;
    // Called on Escape or a backdrop click, unless `locked`.
    onClose: () => void;
    title: string;
    subtitle?: ReactNode;
    // Shown in a tinted tile beside the title.
    icon?: ReactNode;
    tone?: "default" | "danger";
    // Ignores Escape and backdrop clicks, e.g. while saving.
    locked?: boolean;
    children: ReactNode;
}

// The app's centred dialog: a backdrop, a title row and whatever goes below.
// For a quick yes/no use ConfirmDialog, which is built on this; for larger
// forms and settings, a Drawer.
export function Modal({ isOpen, onClose, title, subtitle, icon, tone = "default", locked = false, children }: ModalProps) {
    const titleId = useId();

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && !locked) {
                e.preventDefault();
                onClose();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [isOpen, locked, onClose]);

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
                    onClick={() => !locked && onClose()}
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
                                {icon && (
                                    <div
                                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border [&>svg]:w-5 [&>svg]:h-5 ${
                                            isDanger
                                                ? "bg-red-50 dark:bg-red-950/50 border-red-100 dark:border-red-900/50"
                                                : "bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50"
                                        }`}
                                    >
                                        {icon}
                                    </div>
                                )}
                                <div>
                                    <h3 id={titleId} className="text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                                        {title}
                                    </h3>
                                    {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
                                </div>
                            </div>

                            {children}
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
