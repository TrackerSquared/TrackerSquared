// GET /api/system/info: settings the server was started with.
export interface SystemInfo {
    // The gap the server keeps between requests to one tracker host, so a
    // definition with several steps takes about (steps - 1) times this.
    host_rate_limit_ms: number;
    // API and qui sources never sync more often than this, whatever their
    // own frequency says.
    minimum_sync_frequency_seconds: number;
}

// GET /api/system/version.
export interface SystemVersion {
    version: string;
    commit: string;
    // The newest release on GitHub, as its tag ("v0.3.3"). Absent until the
    // server has checked, either automatically or from "Check for updates".
    latest_version?: string;
    // The server's verdict. Absent when it can't say: a dev or prerelease
    // build, or no check yet.
    update_available?: boolean;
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
