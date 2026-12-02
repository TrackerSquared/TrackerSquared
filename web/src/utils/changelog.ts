import type { ChangelogEntry, ChangelogItem } from "../types/system.ts";
import { sameVersion } from "./version.ts";

// "## [0.3.3] - 2026-12-02" or "## [Unreleased]".
const ENTRY_HEADING = /^##\s+\[([^\]]+)\](?:\s+-\s+(.+))?\s*$/;
const SECTION_HEADING = /^###\s+(.+?)\s*$/;
// "- item" or "  - nested item"; the indent says how deep it sits.
const BULLET = /^(\s*)[-*]\s+(.*)$/;
// "[0.3.3]: https://..." link references at the foot of the file.
const LINK_REFERENCE = /^\[([^\]]+)\]:\s*(\S+)\s*$/;

/**
 * Reads a Keep a Changelog file into releases, newest first as in the file.
 *
 * Only the parts the changelog uses are understood: release and section
 * headings, bullets (nested by indent), plain lines as notes, and link
 * references, which become each release's url. Inline markdown is left in the
 * text for the UI to render.
 */
export function parseChangelog(markdown: string): ChangelogEntry[] {
    const entries: ChangelogEntry[] = [];
    const urls = new Map<string, string>();
    let entry: ChangelogEntry | undefined;
    // Open bullets by depth, so a deeper bullet joins the one above it.
    let stack: { indent: number; item: ChangelogItem }[] = [];

    for (const line of markdown.split(/\r?\n/)) {
        if (!line.trim()) continue;

        const ref = LINK_REFERENCE.exec(line);
        if (ref) {
            // The first one wins if a version is listed twice.
            if (!urls.has(ref[1])) urls.set(ref[1], ref[2]);
            continue;
        }

        const heading = ENTRY_HEADING.exec(line);
        if (heading) {
            entry = { version: heading[1], date: heading[2]?.trim(), notes: [], sections: [] };
            entries.push(entry);
            stack = [];
            continue;
        }

        // The "# Changelog" title, and anything else before the first release.
        if (!entry) continue;

        const section = SECTION_HEADING.exec(line);
        if (section) {
            entry.sections.push({ heading: section[1], items: [] });
            stack = [];
            continue;
        }

        const bullet = BULLET.exec(line);
        if (bullet) {
            const indent = bullet[1].length;
            const item: ChangelogItem = { text: bullet[2].trim(), children: [] };
            while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();

            const parent = stack[stack.length - 1];
            if (parent) {
                parent.item.children.push(item);
            } else {
                // A bullet with no section heading above it gets an unnamed section.
                let current = entry.sections[entry.sections.length - 1];
                if (!current) {
                    current = { heading: "", items: [] };
                    entry.sections.push(current);
                }
                current.items.push(item);
            }
            stack.push({ indent, item });
            continue;
        }

        entry.notes.push(line.trim());
        stack = [];
    }

    for (const e of entries) {
        const url = urls.get(e.version);
        if (url) e.url = url;
    }
    return entries;
}

/** Whether a release has anything in it. Unreleased is empty in a release build. */
export function hasChanges(entry: ChangelogEntry): boolean {
    return entry.notes.length > 0 || entry.sections.some((s) => s.items.length > 0);
}

export function isUnreleased(entry: ChangelogEntry): boolean {
    return entry.version.toLowerCase() === "unreleased";
}

export type ChangelogTag = "current" | "latest" | "unreleased";

export interface ChangelogRow {
    entry: ChangelogEntry;
    tags: ChangelogTag[];
}

/**
 * Tags each release for the About panel.
 *
 * - current: the running version. Nothing gets it on a dev build.
 * - latest: the newest release the server reports, or else the newest in the
 *   changelog.
 * - unreleased: the Unreleased section, dropped when it has nothing in it.
 */
export function tagChangelog(entries: ChangelogEntry[], current?: string, latest?: string): ChangelogRow[] {
    const newest = latest ?? entries.find((e) => !isUnreleased(e))?.version;
    return entries
        .filter((e) => !isUnreleased(e) || hasChanges(e))
        .map((entry) => {
            const tags: ChangelogTag[] = [];
            if (isUnreleased(entry)) {
                tags.push("unreleased");
            } else {
                if (sameVersion(entry.version, current)) tags.push("current");
                if (sameVersion(entry.version, newest)) tags.push("latest");
            }
            return { entry, tags };
        });
}

/**
 * The rows shown before "Show all": Unreleased, the newest `limit` releases,
 * and the running version wherever it is, so users always see their own.
 */
export function collapsedRows(rows: ChangelogRow[], limit: number): ChangelogRow[] {
    let releases = 0;
    return rows.filter((row) => {
        if (row.tags.includes("unreleased")) return true;
        releases++;
        return releases <= limit || row.tags.includes("current");
    });
}
