import type { SystemVersion } from "../types/system.ts";

/**
 * Whether to flag a new release: the server says one is out, and this browser
 * hasn't opened the About tab since it appeared. `seen` is the release last
 * shown there.
 */
export function isUpdatePending(version: SystemVersion | null | undefined, seen: string | null): boolean {
    if (!version?.update_available || !version.latest_version) return false;
    return version.latest_version !== seen;
}
