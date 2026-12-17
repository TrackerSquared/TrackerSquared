// Builds the gjson path the server reads a value with, from where the value sits
// in the response: object keys and array indexes, outermost first.

// The characters gjson reads as plain text in a path key. Mirrors
// isSafePathKeyChar in github.com/tidwall/gjson: letters, digits, _ - :,
// spaces and control characters, and anything past ASCII.
function isSafeKeyChar(code: number): boolean {
    return (
        (code >= 97 && code <= 122) || // a-z
        (code >= 65 && code <= 90) || // A-Z
        (code >= 48 && code <= 57) || // 0-9
        code <= 32 ||
        code > 126 ||
        code === 95 || // _
        code === 45 || // -
        code === 58 // :
    );
}

// One key, with each character gjson would read as syntax (. * ? | # @ ! and
// the like) escaped with a backslash, as gjson.Escape does.
export function escapeGjsonKey(key: string): string {
    let out = "";
    for (const ch of key) {
        if (!isSafeKeyChar(ch.charCodeAt(0))) out += "\\";
        out += ch;
    }
    return out;
}

// e.g. ["response", "userstats", "uploaded"] → "response.userstats.uploaded",
// ["torrents", 0, "size.bytes"] → "torrents.0.size\.bytes".
export function toGjsonPath(path: readonly (string | number)[]): string {
    return path.map((part) => (typeof part === "number" ? String(part) : escapeGjsonKey(part))).join(".");
}
