// Old home of the sync icon, kept while imports move over to icons.tsx.
import { SyncIcon as BaseSyncIcon } from "./icons";

export function SyncIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
    return <BaseSyncIcon className={className} />;
}
