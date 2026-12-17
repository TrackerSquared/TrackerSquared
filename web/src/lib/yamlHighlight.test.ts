import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { highlightYaml, highlightYamlLine, type YamlToken } from "./yamlHighlight.ts";

const kinds = (tokens: YamlToken[]) => tokens.filter((t) => t.text.trim()).map((t) => [t.kind, t.text.trim()]);

describe("highlightYamlLine", () => {
    it("marks a key and a plain value", () => {
        assert.deepEqual(kinds(highlightYamlLine("name: Aither")), [["key", "name"], ["punct", ":"], ["plain", "Aither"]]);
    });

    it("marks list items, keys inside them, numbers and literals", () => {
        assert.deepEqual(kinds(highlightYamlLine("  - points: 5000")), [["punct", "-"], ["key", "points"], ["punct", ":"], ["number", "5000"]]);
        assert.deepEqual(kinds(highlightYamlLine("  - upload")), [["punct", "-"], ["plain", "upload"]]);
        assert.deepEqual(kinds(highlightYamlLine("bufferRatio: 0.4")), [["key", "bufferRatio"], ["punct", ":"], ["number", "0.4"]]);
        assert.deepEqual(kinds(highlightYamlLine("active: true")), [["key", "active"], ["punct", ":"], ["literal", "true"]]);
    });

    it("marks quoted strings and templates", () => {
        assert.deepEqual(kinds(highlightYamlLine('  Authorization: "Bearer {{ .APIKey }}"')), [
            ["key", "Authorization"],
            ["punct", ":"],
            ["string", '"Bearer {{ .APIKey }}"'],
        ]);
        assert.deepEqual(kinds(highlightYamlLine("id: {{ .Vars.userId }}")), [["key", "id"], ["punct", ":"], ["template", "{{ .Vars.userId }}"]]);
    });

    it("marks comments, but not a # inside a value", () => {
        assert.deepEqual(kinds(highlightYamlLine("# a note")), [["comment", "# a note"]]);
        assert.deepEqual(kinds(highlightYamlLine("seeding: 3 # torrents")), [["key", "seeding"], ["punct", ":"], ["number", "3"], ["comment", "# torrents"]]);
        assert.deepEqual(kinds(highlightYamlLine("path: a#b")), [["key", "path"], ["punct", ":"], ["plain", "a#b"]]);
    });

    it("keeps a colon inside a value as the value", () => {
        assert.deepEqual(kinds(highlightYamlLine('format: "1/2/2006 3:04 PM MST"')), [["key", "format"], ["punct", ":"], ["string", '"1/2/2006 3:04 PM MST"']]);
        assert.deepEqual(kinds(highlightYamlLine("url: https://aither.cc")), [["key", "url"], ["punct", ":"], ["plain", "https://aither.cc"]]);
    });

    it("copes with a string still being typed", () => {
        assert.deepEqual(kinds(highlightYamlLine('path: "response.up')), [["key", "path"], ["punct", ":"], ["string", '"response.up']]);
    });
});

describe("highlightYaml", () => {
    it("gives back exactly the text it was given", () => {
        const text = 'name: Aither\n# note\nsteps:\n  - name: user\n    request:\n      path: "/api/user"\n      headers:\n        Authorization: "Bearer {{ .APIKey }}"\n\n  -   odd:   spacing  # c\n';
        assert.equal(highlightYaml(text).map((line) => line.map((t) => t.text).join("")).join("\n"), text);
    });
});
