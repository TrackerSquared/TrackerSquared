// A small dot on a nav item that has something new, such as an update.
// Decorative: say what it means in the item's own label. Position it with
// className; the parent needs `relative`.
export function NoticeDot({ className = "" }: { className?: string }) {
    return <span aria-hidden className={`w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface pointer-events-none ${className}`} />;
}
