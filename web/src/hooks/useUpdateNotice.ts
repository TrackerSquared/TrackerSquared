import { useCallback } from "react";
import { useVersion } from "./useVersion";
import { useStoredState } from "./useStoredState";
import { isUpdatePending } from "../utils/updateNotice";
import { storageKey } from "../utils/viewState";

// The release last shown on the About tab in this browser.
const SEEN_KEY = storageKey("updates", "seen");

const parseSeen = (value: unknown): string | null | undefined => (typeof value === "string" ? value : undefined);

export interface UseUpdateNoticeResult {
    // A new release is out and the About tab hasn't been opened since.
    pending: boolean;
    // Clears the notice until the next release.
    markSeen: () => void;
}

export function useUpdateNotice(): UseUpdateNoticeResult {
    const { version } = useVersion();
    const [seen, setSeen] = useStoredState<string | null>(SEEN_KEY, null, parseSeen);
    const pending = isUpdatePending(version, seen);
    const latest = version?.latest_version;

    const markSeen = useCallback(() => {
        if (latest) setSeen(latest);
    }, [latest, setSeen]);

    return { pending, markSeen };
}
