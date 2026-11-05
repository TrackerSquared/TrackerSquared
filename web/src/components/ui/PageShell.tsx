// <PageShell>: a page's outer column, centred with the app's side gutters and
// 24px between sections. 7xl for list and overview pages, 5xl for one-item
// pages and forms. It is the page's <main> landmark, so pages shouldn't add another.
import type { ReactNode } from "react";

const WIDTHS = { "7xl": "max-w-7xl", "5xl": "max-w-5xl" } as const;

interface PageShellProps {
    width?: keyof typeof WIDTHS;
    className?: string;
    children: ReactNode;
}

export function PageShell({ width = "7xl", className = "", children }: PageShellProps) {
    return <main className={`${WIDTHS[width]} mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 ${className}`}>{children}</main>;
}
