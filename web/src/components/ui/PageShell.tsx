// <PageShell>: a page's outer column, centred with the app's side gutters and
// 24px between sections. Every page uses the same width (7xl, matching the
// navbar) so the header and Back link stay put when moving between pages; a
// section that reads badly at full width narrows itself instead. It is the
// page's <main> landmark, so pages shouldn't add another.
import type { ReactNode } from "react";

interface PageShellProps {
    className?: string;
    children: ReactNode;
}

export function PageShell({ className = "", children }: PageShellProps) {
    return <main className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 ${className}`}>{children}</main>;
}
