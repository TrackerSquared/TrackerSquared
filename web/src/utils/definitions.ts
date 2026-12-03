import type { Definition } from "../types/tracker";

// Whether the server can sync this tracker through its API, which it does when
// the definition lists at least one step.
export function supportsApiSync(def: Pick<Definition, "steps"> | undefined): boolean {
    return (def?.steps?.length ?? 0) > 0;
}

// Whether an API sync reads the join date, so the server can fill it in after
// the first sync. Userscripts may send one too, but they can't be relied on.
export function apiReadsJoinDate(def: Pick<Definition, "steps"> | undefined): boolean {
    return def?.steps?.some((step) => step.response?.join_date) ?? false;
}
