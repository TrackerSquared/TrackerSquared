import type { Definition } from "../types/tracker";

// Whether the server can sync this tracker through its API. Mirrors the Go
// Definition.GetSteps(): a definition either lists `steps`, or describes a
// single call with a top-level `request` and `response`.
export function supportsApiSync(def: Pick<Definition, "steps" | "request" | "response"> | undefined): boolean {
    if (!def) return false;
    if (def.steps && def.steps.length > 0) return true;
    return Boolean(def.request && def.response);
}
