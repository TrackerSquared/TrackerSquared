// Splits YAML into coloured pieces for the definition editor. Line by line and
// forgiving: it only has to look right, the server does the real parsing. The
// pieces' text joined back together is always exactly the input.

export type YamlTokenKind = "key" | "string" | "number" | "literal" | "template" | "comment" | "punct" | "plain";

export interface YamlToken {
    kind: YamlTokenKind;
    text: string;
}

// A key at the start of a line (after any indent and list dash): a bare word, or
// a quoted one, followed by a colon and then a space or the end of the line.
const KEY = /^(\s*)(-\s+)?("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^\s#'"{[\]][^:#]*?)(:)(?=\s|$)/;
const DASH = /^(\s*)(-)(?=\s|$)/;
// In a value: a template, a quoted string (possibly unfinished while typing),
// or a comment, which needs a space before its #.
const VALUE_PART = /(\{\{.*?\}\})|("(?:[^"\\]|\\.)*"?)|('(?:[^']|'')*'?)|((?:^|\s)#.*$)/g;
const NUMBER = /^[-+]?(\d[\d_]*(\.\d*)?([eE][-+]?\d+)?|\.\d+)$/;
const LITERAL = /^(true|false|yes|no|on|off|null|~)$/i;

function plainPart(text: string, out: YamlToken[]) {
    const trimmed = text.trim();
    const kind: YamlTokenKind = NUMBER.test(trimmed) ? "number" : LITERAL.test(trimmed) ? "literal" : "plain";
    out.push({ kind, text });
}

function valueTokens(text: string, out: YamlToken[]) {
    let last = 0;
    for (const match of text.matchAll(VALUE_PART)) {
        const at = match.index ?? 0;
        if (at > last) plainPart(text.slice(last, at), out);
        const kind: YamlTokenKind = match[1] ? "template" : match[4] !== undefined ? "comment" : "string";
        out.push({ kind, text: match[0] });
        last = at + match[0].length;
    }
    if (last < text.length) plainPart(text.slice(last), out);
}

export function highlightYamlLine(line: string): YamlToken[] {
    const out: YamlToken[] = [];
    if (/^\s*#/.test(line)) return [{ kind: "comment", text: line }];

    let rest = line;
    const key = KEY.exec(line);
    if (key) {
        if (key[1]) out.push({ kind: "plain", text: key[1] });
        if (key[2]) out.push({ kind: "punct", text: key[2] });
        out.push({ kind: "key", text: key[3] }, { kind: "punct", text: key[4] });
        rest = line.slice(key[0].length);
    } else {
        const dash = DASH.exec(line);
        if (dash) {
            if (dash[1]) out.push({ kind: "plain", text: dash[1] });
            out.push({ kind: "punct", text: dash[2] });
            rest = line.slice(dash[0].length);
        }
    }
    if (rest) valueTokens(rest, out);
    return out;
}

export function highlightYaml(text: string): YamlToken[][] {
    return text.split("\n").map(highlightYamlLine);
}
