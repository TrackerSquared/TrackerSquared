export interface SystemVersion {
    version: string;
    commit: string;
    // TODO(backend): the newest release, looked up and cached by the server
    // (GET /api/version, or a separate GET /api/version/latest). Absent until
    // the backend sends it, and the About tab shows no update check until then.
    latest_version?: string;
    release_url?: string;
    checked_at?: string;
}

// TODO(backend): one release from CHANGELOG.md, served by GET /api/changelog.
// Nothing fetches this yet.
export interface ChangelogEntry {
    version: string;
    date: string;
    // Heading ("Added", "Fixed", ...) to its bullet points, in file order.
    sections: Record<string, string[]>;
}
