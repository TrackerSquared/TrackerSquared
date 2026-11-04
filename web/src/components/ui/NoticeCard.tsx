import type { ReactNode } from "react";

// A centred card for a page with nothing to show: a heading, then an
// explanation and what to do next.
export function NoticeCard({ title, children, as: Heading = "h2" }: { title: string; children?: ReactNode; as?: "h1" | "h2" }) {
    return (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-3">
            <Heading className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</Heading>
            {children}
        </div>
    );
}
