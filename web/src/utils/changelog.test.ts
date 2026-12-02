import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasChanges, isUnreleased, parseChangelog } from "./changelog.ts";

const SAMPLE = `# Changelog

## [Unreleased]

## [0.3.3] - 2026-12-02

### Fixed

- Custom metric failed with \`int\` types
- **Breaking:** something changed

## [0.2.0] - 2026-11-20

### Added

- Authentication system
  - User & login
  - API Keys
- Universal styling

### Changed

- Updated README

## [0.1.0] - 2026-11-04

Moved repository to new clean repository.

[Unreleased]: https://example.com/compare/v0.3.3...HEAD
[0.3.3]: https://example.com/compare/v0.3.2...v0.3.3
[0.1.0]: https://example.com/releases/tag/v0.1.0
`;

describe("parseChangelog", () => {
    const entries = parseChangelog(SAMPLE);

    it("reads every release in file order", () => {
        assert.deepEqual(
            entries.map((e) => e.version),
            ["Unreleased", "0.3.3", "0.2.0", "0.1.0"],
        );
    });

    it("reads the date when there is one", () => {
        assert.equal(entries[0].date, undefined);
        assert.equal(entries[1].date, "2026-12-02");
    });

    it("keeps an empty Unreleased section as an empty entry", () => {
        assert.deepEqual(entries[0].sections, []);
        assert.deepEqual(entries[0].notes, []);
    });

    it("groups bullets under their section headings, in order", () => {
        const sections = entries[2].sections;
        assert.deepEqual(
            sections.map((s) => s.heading),
            ["Added", "Changed"],
        );
        assert.deepEqual(
            sections[1].items.map((i) => i.text),
            ["Updated README"],
        );
    });

    it("nests indented bullets under the bullet above", () => {
        const [auth, styling] = entries[2].sections[0].items;
        assert.equal(auth.text, "Authentication system");
        assert.deepEqual(
            auth.children.map((c) => c.text),
            ["User & login", "API Keys"],
        );
        assert.equal(styling.text, "Universal styling");
        assert.deepEqual(styling.children, []);
    });

    it("leaves inline markdown in the text", () => {
        assert.deepEqual(
            entries[1].sections[0].items.map((i) => i.text),
            ["Custom metric failed with `int` types", "**Breaking:** something changed"],
        );
    });

    it("keeps plain lines as notes", () => {
        assert.deepEqual(entries[3].notes, ["Moved repository to new clean repository."]);
        assert.deepEqual(entries[3].sections, []);
    });

    it("attaches link references as urls", () => {
        assert.equal(entries[0].url, "https://example.com/compare/v0.3.3...HEAD");
        assert.equal(entries[1].url, "https://example.com/compare/v0.3.2...v0.3.3");
        assert.equal(entries[2].url, undefined);
    });

    it("does not turn the title or link references into content", () => {
        for (const e of entries) {
            assert.ok(!e.notes.some((n) => n.startsWith("[") || n.startsWith("#")));
        }
    });

    it("handles CRLF line endings", () => {
        const crlf = parseChangelog(SAMPLE.replace(/\n/g, "\r\n"));
        assert.deepEqual(crlf, entries);
    });

    it("puts bullets with no heading in an unnamed section", () => {
        const [entry] = parseChangelog("## [1.0.0]\n\n- loose item\n");
        assert.deepEqual(entry.sections, [{ heading: "", items: [{ text: "loose item", children: [] }] }]);
    });

    it("returns nothing for an empty file", () => {
        assert.deepEqual(parseChangelog(""), []);
    });
});

describe("hasChanges", () => {
    const entries = parseChangelog(SAMPLE);

    it("is false for a release with nothing in it", () => {
        assert.equal(hasChanges(entries[0]), false);
    });

    it("is true for a release with bullets or notes", () => {
        assert.equal(hasChanges(entries[1]), true);
        assert.equal(hasChanges(entries[3]), true);
    });

    it("is false when sections exist but have no bullets", () => {
        const [entry] = parseChangelog("## [Unreleased]\n\n### Added\n");
        assert.equal(hasChanges(entry), false);
    });
});

describe("isUnreleased", () => {
    it("matches the Unreleased heading, in any case", () => {
        const [a, b] = parseChangelog("## [Unreleased]\n## [unreleased]\n## [1.0.0]\n");
        assert.equal(isUnreleased(a), true);
        assert.equal(isUnreleased(b), true);
    });

    it("does not match a release", () => {
        const [entry] = parseChangelog("## [1.0.0] - 2026-01-01\n");
        assert.equal(isUnreleased(entry), false);
    });
});
