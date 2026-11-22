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

// Lowercase letters and digits only, so "Torrent Leech" and "torrentleech" compare equal.
function squash(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Picks the qui tracker group that most likely belongs to a tracker: an exact
 * match on its name or slug, otherwise the only group whose name contains (or
 * is contained in) the tracker's name. Returns null when there is no single
 * candidate, so nothing is preselected on a guess.
 */
export function suggestQuiGroup(groupNames: string[], trackerName?: string, trackerSlug?: string): string | null {
    const wanted = [trackerName, trackerSlug].map((s) => squash(s ?? "")).filter(Boolean);
    if (wanted.length === 0) return null;

    const exact = groupNames.find((g) => wanted.includes(squash(g)));
    if (exact) return exact;

    const name = squash(trackerName ?? "");
    if (!name) return null;
    const partial = groupNames.filter((g) => {
        const group = squash(g);
        return group !== "" && (group.includes(name) || name.includes(group));
    });
    return partial.length === 1 ? partial[0] : null;
}
