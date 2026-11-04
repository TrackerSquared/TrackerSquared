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
