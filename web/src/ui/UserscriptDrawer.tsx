import { useState } from "react";
import { Drawer } from "../components/common/Drawer";
import { DRAWER_BODY_CLASS, DRAWER_FOOTER_CLASS } from "../components/common/drawerStyles";
import { Link } from "react-router-dom";
import { USERSCRIPT_SKIP_MODAL_KEY } from "../utils/userscriptParams";
import { Button } from "../components/ui/Button";
import { Alert } from "../components/ui/Alert"


interface UserscriptDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    trackerName: string;
    slug?: string;
    // Makes this install's key and starts the download; resolves true once it's on its way.
    onInstall: () => Promise<boolean>;
    // A key is being made.
    busy?: boolean;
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

function UserscriptContent({ onClose, onInstall, busy }: UserscriptDrawerProps) {
    const [dontShowAgain, setDontShowAgain] = useState(false);

    // Stays open if the key couldn't be made, so the user can try again.
    const handleOpen = async () => {
        if (!(await onInstall())) return;
        if (dontShowAgain) {
            try {
                localStorage.setItem(USERSCRIPT_SKIP_MODAL_KEY, "true");
            } catch {
                // Ignore storage errors
            }
        }
        onClose();
    };

    return (
        <>

                {/* Body */}
                <div className={`${DRAWER_BODY_CLASS} space-y-4 text-xs text-fg-secondary`}>
                    <Alert tone="warning" title="Prerequisite">
                        A userscript manager extension such as <a href="https://www.tampermonkey.net/" target="_blank" rel="noreferrer" className="underline font-medium">Tampermonkey</a> or <a href="https://violentmonkey.github.io/" target="_blank" rel="noreferrer" className="underline font-medium">Violentmonkey</a> must be installed in your browser.
                    </Alert>

                    <div className="space-y-2 leading-relaxed">
                        <p className="font-semibold text-fg">Setup:</p>
                        <ol className="list-decimal pl-4 space-y-1.5 text-fg-secondary">
                            <li>Click <strong>Install</strong> below to prompt your extension.</li>
                            <li>Your userscript extension will recognize it and prompt you to install it.</li>
                            <li>Once installed, the script runs in the background when you browse the tracker site and automatically syncs your stats to Tracker Squared.</li>
                        </ol>
                    </div>

                    <p className="leading-relaxed text-fg-muted">
                        Installing creates a key for this browser. You can see or revoke it in{" "}
                        <Link to="/settings?tab=account" onClick={onClose} className="font-semibold text-accent-fg hover:underline">
                            Settings → Account
                        </Link>
                        .
                    </p>

                    <div className="pt-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-fg-muted">
                            <input
                                type="checkbox"
                                checked={dontShowAgain}
                                onChange={(e) => setDontShowAgain(e.target.checked)}
                                className="rounded border-line-emphasis accent-accent focus:ring-focus"
                            />
                            <span>Don't show this again</span>
                        </label>
                    </div>
                </div>

                {/* Footer */}
                <div className={`${DRAWER_FOOTER_CLASS} justify-end`}>
                    <Button
                        onClick={onClose}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        onClick={handleOpen}
                        busy={busy}
                    >
                        Install
                    </Button>
                </div>
        </>
    );
}
