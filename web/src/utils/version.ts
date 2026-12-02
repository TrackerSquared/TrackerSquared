export function formatVersion(versionStr?: string): string {
    if (!versionStr) return "dev";
    return /^\d/.test(versionStr) ? `v${versionStr}` : versionStr;
}

export function formatCommit(commitStr?: string): string {
    if (!commitStr || commitStr === "none") {
        return "Latest build";
    }
    return `Commit ${commitStr.slice(0, 7)}`;
}

// Whether two versions name the same release, so "v0.3.3" (from a git tag)
// matches "0.3.3" (from the changelog). Anything else must match exactly.
export function sameVersion(a?: string, b?: string): boolean {
    if (!a || !b) return false;
    return a.replace(/^v(?=\d)/, "") === b.replace(/^v(?=\d)/, "");
}
