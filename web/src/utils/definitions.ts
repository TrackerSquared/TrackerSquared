import type { Definition } from "../types/tracker";

// Whether the server can sync this tracker through its API, which it does when
// the definition lists at least one step.
export function supportsApiSync(def: Pick<Definition, "steps"> | undefined): boolean {
    return (def?.steps?.length ?? 0) > 0;
}
