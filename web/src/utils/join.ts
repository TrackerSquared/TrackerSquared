import type { JoinMethod, TrackerJoin } from "../types/tracker.ts";

// The join methods in the order they're offered, with how each reads on its own
// ("Interview") and in a sentence ("via interview").
export const JOIN_METHODS: readonly { value: JoinMethod; label: string; phrase: string; title: string }[] = [
    { value: "recruitment", label: "Recruitment", phrase: "recruitment", title: "Official thread on another tracker" },
    { value: "open_signup", label: "Open signup", phrase: "open signup", title: "Registration was open" },
    { value: "interview", label: "Interview", phrase: "interview", title: "You passed their interview" },
    { value: "invite", label: "Invite", phrase: "invite", title: "A member invited you" },
    { value: "other", label: "Other", phrase: "other", title: "Anything else; say how" },
];

export function joinMethodLabel(method: JoinMethod): string {
    return JOIN_METHODS.find((m) => m.value === method)?.label ?? method;
}

// Only an invite or a recruitment can come through another tracker.
// The method on its own. For "other" the note says what it was, so it stands in.
export function joinMethodText(join: TrackerJoin): string | null {
    if (!join.method) return null;
    if (join.method === "other" && join.note) return join.note;
    return joinMethodLabel(join.method);
}

export function takesSource(method: JoinMethod | null | ""): boolean {
    return method === "invite" || method === "recruitment";
}

// The name to show for a join's source: the user's tracker, else a definition
// of that slug (a tracker they don't track), else the slug itself.
export function joinSourceName(
    slug: string,
    trackers: readonly { slug: string; name: string }[],
    definitions: readonly { slug: string; name: string }[]
): string {
    return trackers.find((t) => t.slug === slug)?.name ?? definitions.find((d) => d.slug === slug)?.name ?? slug;
}

// How the tracker was joined, as the end of a sentence: "via RED invite",
// "via an invite", "via interview", "via seedbox promotion" (an "other" note).
// Null when it isn't known, or when it's "other" with no note to say what.
export function joinPhrase(join: TrackerJoin | null | undefined, nameOf: (slug: string) => string): string | null {
    if (!join?.method) return null;
    const method = JOIN_METHODS.find((m) => m.value === join.method);
    if (!method) return null;
    if (join.from && takesSource(join.method)) return `via ${nameOf(join.from)} ${method.phrase}`;
    if (join.method === "invite") return "via an invite";
    if (join.method === "other") return join.note ? `via ${join.note}` : null;
    return `via ${method.phrase}`;
}

// The same, as a label on its own: "Invite from RED", "Recruitment",
// "Seedbox promotion" (an "other" note).
export function joinSummary(join: TrackerJoin | null | undefined, nameOf: (slug: string) => string): string | null {
    if (!join?.method) return null;
    const label = joinMethodText(join);
    return join.from && takesSource(join.method) ? `${label} from ${nameOf(join.from)}` : label;
}
