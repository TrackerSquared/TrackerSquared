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

// One release from CHANGELOG.md (GET /api/system/changelog), parsed by
// utils/changelog.ts.
export interface ChangelogEntry {
    // "0.3.3", or "Unreleased".
    version: string;
    date?: string;
    // The compare link from the file's link references.
    url?: string;
    // Plain lines that aren't bullets, such as a one-line release summary.
    notes: string[];
    // "Added", "Fixed", ... in file order.
    sections: ChangelogSection[];
}

export interface ChangelogSection {
    // Empty for bullets with no heading above them.
    heading: string;
    items: ChangelogItem[];
}

// One bullet. Text keeps its inline markdown (**bold**, `code`).
export interface ChangelogItem {
    text: string;
    children: ChangelogItem[];
}
