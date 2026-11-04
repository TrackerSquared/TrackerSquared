import { useState } from "react";
import { Drawer } from "../components/common/Drawer";
import { DRAWER_BODY_CLASS, DRAWER_FOOTER_CLASS } from "../components/common/drawerStyles";
import { getUserscriptDownloadUrl, type UserscriptUrlParams } from "../api/userscripts";

export const USERSCRIPT_SKIP_MODAL_KEY = "tracker_squared_skip_userscript_modal";

interface UserscriptDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    trackerName: string;
    slug?: string;
    params?: UserscriptUrlParams;
}

const CODE_ICON = (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
    </svg>
);

// How to install a tracker's userscript, with an Install button. The drawer
// stays mounted so it can slide out; the content only mounts while open.
export function UserscriptDrawer(props: UserscriptDrawerProps) {
    const open = props.isOpen && Boolean(props.slug);
    return (
        <Drawer
            isOpen={open}
            onClose={props.onClose}
            width="md"
            title="Browser Userscript"
            description={props.trackerName}
            icon={CODE_ICON}
        >
            {open && <UserscriptContent {...props} />}
        </Drawer>
    );
}

function UserscriptContent({ onClose, slug, params }: UserscriptDrawerProps) {
    const [dontShowAgain, setDontShowAgain] = useState(false);

    const handleOpen = () => {
        if (!slug) return;
        if (dontShowAgain) {
            try {
                localStorage.setItem(USERSCRIPT_SKIP_MODAL_KEY, "true");
            } catch {
                // Ignore storage errors
            }
        }
        window.location.assign(getUserscriptDownloadUrl(slug, params));
        onClose();
    };

    return (
        <>

                {/* Body */}
                <div className={`${DRAWER_BODY_CLASS} space-y-4 text-xs text-slate-600 dark:text-slate-300`}>
                    <div className="p-3.5 bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl text-amber-900 dark:text-amber-200 leading-relaxed">
                        <span className="font-semibold block mb-0.5 text-amber-950 dark:text-amber-300">Prerequisite</span>
                        A userscript manager extension such as <a href="https://www.tampermonkey.net/" target="_blank" rel="noreferrer" className="underline font-medium hover:text-amber-800 dark:hover:text-amber-300">Tampermonkey</a> or <a href="https://violentmonkey.github.io/" target="_blank" rel="noreferrer" className="underline font-medium hover:text-amber-800 dark:hover:text-amber-300">Violentmonkey</a> must be installed in your browser.
                    </div>

                    <div className="space-y-2 leading-relaxed">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">Setup:</p>
                        <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 dark:text-slate-300">
                            <li>Click <strong>Install</strong> below to prompt your extension.</li>
                            <li>Your userscript extension will recognize it and prompt you to install it.</li>
                            <li>Once installed, the script runs in the background when you browse the tracker site and automatically syncs your stats to Tracker Squared.</li>
                        </ol>
                    </div>

                    <div className="pt-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-slate-600 dark:text-slate-400">
                            <input
                                type="checkbox"
                                checked={dontShowAgain}
                                onChange={(e) => setDontShowAgain(e.target.checked)}
                                className="rounded border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-blue-600 focus:ring-blue-500"
                            />
                            <span>Don't show this again</span>
                        </label>
                    </div>
                </div>

                {/* Footer */}
                <div className={`${DRAWER_FOOTER_CLASS} justify-end`}>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleOpen}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl transition-all shadow-xs cursor-pointer"
                    >
                        <span>Install</span>
                    </button>
                </div>
        </>
    );
}
