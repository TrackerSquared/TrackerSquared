import type { ImportCandidate } from "../../types/prowlarr";
import type { Definition, Tracker } from "../../types/tracker";

// The Prowlarr indexers that would make one tracker, e.g. "Aither" and
// "Aither - FL" under Aither. Indexers that matched no definition share one
// "unmatched" group, as they can't be imported.
export type GroupState = "importable" | "added" | "unmatched";

export interface CandidateGroup {
    // The definition's slug, or null for the unmatched group.
    slug: string | null;
    // The definition's name, for showing.
    name: string;
    state: GroupState;
    candidates: ImportCandidate[];
}

// What the user picked: one tracker and some of its indexers.
export interface ImportPick {
    slug: string;
    prowlarrIds: number[];
}

// A pick with what the add-tracker wizard fills in from it.
export interface ImportSelection extends ImportPick {
    // The tracker's name, from its definition.
    name: string;
    // The first chosen indexer's URL, in Prowlarr's order, as the server uses,
    // without a trailing slash so it matches the definition's URLs.
    url: string;
    indexerNames: string[];
}

const STATE_ORDER: Record<GroupState, number> = { importable: 0, added: 1, unmatched: 2 };

function matchesSearch(candidate: ImportCandidate, term: string): boolean {
    return candidate.name.toLowerCase().includes(term) || candidate.url.toLowerCase().includes(term);
}

// Groups candidates by tracker: ones that can be imported first, then ones
// already added, then the unmatched group, each by name. A search keeps a whole
// group when its tracker's name matches, otherwise only the matching indexers.
export function groupCandidates(
    candidates: ImportCandidate[],
    definitions: Pick<Definition, "slug" | "name">[],
    trackers: Pick<Tracker, "slug">[],
    search = "",
): CandidateGroup[] {
    const term = search.trim().toLowerCase();
    const added = new Set(trackers.map((t) => t.slug));
    const bySlug = new Map<string | null, CandidateGroup>();

    for (const candidate of candidates) {
        let group = bySlug.get(candidate.slug);
        if (!group) {
            const slug = candidate.slug;
            group =
                slug === null
                    ? { slug, name: "No matching definition", state: "unmatched", candidates: [] }
                    : {
                          slug,
                          name: definitions.find((d) => d.slug === slug)?.name ?? slug,
                          state: added.has(slug) ? "added" : "importable",
                          candidates: [],
                      };
            bySlug.set(slug, group);
        }
        group.candidates.push(candidate);
    }

    const groups: CandidateGroup[] = [];
    for (const group of bySlug.values()) {
        if (term && !(group.slug !== null && group.name.toLowerCase().includes(term))) {
            const matching = group.candidates.filter((c) => matchesSearch(c, term));
            if (matching.length === 0) continue;
            groups.push({ ...group, candidates: matching });
        } else {
            groups.push(group);
        }
    }

    return groups.sort(
        (a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
    );
}

// How much of a group the pick holds, for its header checkbox.
export function groupPickState(pick: ImportPick | null, group: CandidateGroup): "all" | "some" | "none" {
    if (!pick || pick.slug !== group.slug) return "none";
    const picked = group.candidates.filter((c) => pick.prowlarrIds.includes(c.prowlarr_id)).length;
    if (picked === 0) return "none";
    return picked === group.candidates.length ? "all" : "some";
}

// Ticking a group picks all of its indexers, replacing a pick from another
// group. Unticking a fully picked group clears the pick.
export function toggleGroup(pick: ImportPick | null, group: CandidateGroup): ImportPick | null {
    if (group.state !== "importable" || group.slug === null) return pick;
    if (groupPickState(pick, group) === "all") return null;
    return { slug: group.slug, prowlarrIds: group.candidates.map((c) => c.prowlarr_id) };
}

// Ticking an indexer from another tracker starts a new pick with just it, as an
// import is one tracker. Unticking the last indexer clears the pick.
export function toggleCandidate(pick: ImportPick | null, group: CandidateGroup, candidate: ImportCandidate): ImportPick | null {
    if (group.state !== "importable" || group.slug === null) return pick;
    if (!pick || pick.slug !== group.slug) return { slug: group.slug, prowlarrIds: [candidate.prowlarr_id] };
    const prowlarrIds = pick.prowlarrIds.includes(candidate.prowlarr_id)
        ? pick.prowlarrIds.filter((id) => id !== candidate.prowlarr_id)
        : [...pick.prowlarrIds, candidate.prowlarr_id];
    return prowlarrIds.length === 0 ? null : { slug: group.slug, prowlarrIds };
}

// Fills in a pick from the candidates, keeping Prowlarr's order. Null when the
// pick no longer matches anything (Prowlarr changed underneath it).
export function selectionFor(
    pick: ImportPick,
    candidates: ImportCandidate[],
    definitions: Pick<Definition, "slug" | "name">[],
): ImportSelection | null {
    const chosen = candidates.filter((c) => c.slug === pick.slug && pick.prowlarrIds.includes(c.prowlarr_id));
    if (chosen.length === 0) return null;
    return {
        slug: pick.slug,
        prowlarrIds: chosen.map((c) => c.prowlarr_id),
        name: definitions.find((d) => d.slug === pick.slug)?.name ?? pick.slug,
        url: chosen[0].url.replace(/\/+$/, ""),
        indexerNames: chosen.map((c) => c.name),
    };
}

// Reads a pick from a list of Prowlarr IDs, such as the wizard's ?prowlarr=
// link. Null unless every ID is a known indexer and they all match the same
// tracker, one that hasn't been added yet.
export function pickFromIds(
    ids: number[],
    candidates: ImportCandidate[],
    trackers: Pick<Tracker, "slug">[],
): ImportPick | null {
    if (ids.length === 0) return null;
    const chosen = ids.map((id) => candidates.find((c) => c.prowlarr_id === id));
    const slug = chosen[0]?.slug;
    if (!slug || chosen.some((c) => c?.slug !== slug)) return null;
    if (trackers.some((t) => t.slug === slug)) return null;
    return { slug, prowlarrIds: [...new Set(ids)] };
}

// The add-tracker wizard, starting on an import of these indexers.
export function importWizardPath(prowlarrIds: number[]): string {
    return `/trackers/new?prowlarr=${prowlarrIds.join(",")}`;
}

// Parses "36,37" into IDs, as importWizardPath writes them. Null when any part isn't a whole number.
export function parseIdList(value: string): number[] | null {
    const parts = value.split(",").map((p) => p.trim());
    if (parts.some((p) => !/^\d+$/.test(p))) return null;
    return parts.map(Number);
}

export interface ImportSummary {
    // Trackers that can be imported, and ones already added.
    ready: number;
    added: number;
    // Indexers that match no definition.
    unsupported: number;
}

// Counts for a one-line overview, e.g. "4 ready · 3 added · 2 unsupported".
export function importSummary(groups: CandidateGroup[]): ImportSummary {
    const summary: ImportSummary = { ready: 0, added: 0, unsupported: 0 };
    for (const group of groups) {
        if (group.state === "importable") summary.ready++;
        else if (group.state === "added") summary.added++;
        else summary.unsupported += group.candidates.length;
    }
    return summary;
}
