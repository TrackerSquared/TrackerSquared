/**
 * Normalizes a URL or hostname string down to a canonical lowercase domain hostname.
 * Strips protocol, port, path, and leading 'www.'.
 */
export function normalizeHost(urlStr: string): string {
    if (!urlStr) return "";
    try {
        const withProto = urlStr.includes("://") ? urlStr : `https://${urlStr}`;
        return new URL(withProto).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
        return urlStr.replace(/^https?:\/\//i, "").replace(/^www\./i, "").split("/")[0].toLowerCase();
    }
}

/**
 * Checks whether two hosts/URLs match or share a subdomain relationship.
 */
export function hostsMatch(hostA: string, hostB: string): boolean {
    const normA = normalizeHost(hostA);
    const normB = normalizeHost(hostB);
    if (!normA || !normB) return false;
    return normA === normB || normA.endsWith(`.${normB}`) || normB.endsWith(`.${normA}`);
}

/**
 * Checks whether any of the candidate URLs match the given tracker URL.
 */
export function matchesTrackerUrl(candidateUrls: string[] | undefined | null, trackerUrl?: string): boolean {
    if (!trackerUrl || !candidateUrls || candidateUrls.length === 0) return false;
    const targetHost = normalizeHost(trackerUrl);
    if (!targetHost) return false;

    return candidateUrls.some((u) => {
        const candidateHost = normalizeHost(u);
        return candidateHost ? hostsMatch(candidateHost, targetHost) : false;
    });
}
