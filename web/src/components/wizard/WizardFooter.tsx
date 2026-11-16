import type { ReactNode } from "react";

interface WizardFooterProps {
    // The way out on the left (Cancel, Skip), if there is one.
    start?: ReactNode;
    // Back and Next on the right.
    children: ReactNode;
}

// A wizard's button bar. It sticks to the bottom of the screen, so it stays in
// view on long steps.
export function WizardFooter({ start, children }: WizardFooterProps) {
    return (
        <div className="sticky bottom-0 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-well backdrop-blur-sm border-t border-line flex items-center justify-between gap-3">
            {/* Kept even when empty, so the buttons stay on the right */}
            <div>{start}</div>
            <div className="flex items-center gap-2">{children}</div>
        </div>
    );
}
