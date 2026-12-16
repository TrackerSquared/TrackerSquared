import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { queries } from "../../api/queries";
import { useDefinitions } from "../../hooks/useDefinitions";
import { AnimatedHeight } from "../../components/common/AnimatedHeight";
import { TrackerSelect, type TrackerSelectItem } from "../../components/common/TrackerSelect";
import { CheckIcon, XIcon } from "../../components/ui/icons";
import { JoinMethodIcon } from "../../components/tracker/JoinMethodIcon";
import { HELP_CLASS, INPUT_CLASS, LABEL_CLASS } from "../../components/ui/formStyles";
import type { JoinMethod } from "../../types/tracker";
import { JOIN_METHODS, takesSource } from "../../utils/join";
import { JOIN_SLUG, type JoinFormValue } from "./trackerJoin";

interface TrackerJoinFieldsProps {
    value: JoinFormValue;
    onChange: (next: JoinFormValue) => void;
    // The tracker being set up or edited, left out of the source list.
    selfSlug: string;
    disabled?: boolean;
}

const CARD =
    "relative text-left px-3 py-2 rounded-xl border flex flex-col gap-0.5 transition duration-200 active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus";

// How the account was got: a card per method, then the tracker an invite or
// recruitment came through and a note. For "other" the note says how, so it
// takes the note's place. Three cards a row in the drawer, all six in one row
// when there's room (the add wizard). Shared by both.
export function TrackerJoinFields({ value, onChange, selfSlug, disabled = false }: TrackerJoinFieldsProps) {
    const { data: trackers } = useQuery(queries.trackers.list());
    const { definitions } = useDefinitions();
    const set = (patch: Partial<JoinFormValue>) => onChange({ ...value, ...patch });

    // Your trackers, then trackers with a definition you don't track. A saved
    // or typed slug that's neither (e.g. a closed tracker) is added so it shows.
    const tracked = new Set((trackers ?? []).map((t) => t.slug));
    const notTracked = <span className={HELP_CLASS}>not tracked</span>;
    const items: TrackerSelectItem[] = [
        ...(trackers ?? []).map((t) => ({ value: t.slug, name: t.name, slug: t.slug, label: t.definition?.abbr })),
        ...definitions
            .filter((d) => !tracked.has(d.slug))
            .map((d) => ({ value: d.slug, name: d.name, slug: d.slug, label: d.abbr, meta: notTracked })),
    ];
    if (value.from && !items.some((i) => i.value === value.from)) {
        items.push({ value: value.from, name: value.from, meta: notTracked });
    }
    const typedSlug = (query: string): TrackerSelectItem[] => {
        const slug = query.toLowerCase();
        if (!JOIN_SLUG.test(slug) || items.some((i) => i.value === slug)) return [];
        return [{ value: slug, name: `Use “${slug}”`, description: "A tracker that isn't listed, e.g. one that has closed" }];
    };

    const pick = (method: JoinMethod | "") =>
        // Only an invite or recruitment comes through another tracker.
        set(takesSource(method) ? { method } : { method, from: "" });
    const showSource = takesSource(value.method);
    const isOther = value.method === "other";

    return (
        <div className="@container">
            <div role="radiogroup" aria-label="How you joined" className="grid grid-cols-2 @sm:grid-cols-3 @3xl:grid-cols-6 gap-2">
                {JOIN_METHODS.map((m) => {
                    const on = value.method === m.value;
                    return (
                        <button
                            key={m.value}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            disabled={disabled}
                            onClick={() => pick(m.value)}
                            className={`${CARD} ${
                                on
                                    ? "border-accent bg-accent-soft text-fg"
                                    : "border-line bg-well text-fg-secondary hover:border-line-emphasis"
                            }`}
                        >
                            <span className="flex items-center gap-2 pr-4">
                                <JoinMethodIcon
                                    method={m.value}
                                    className={`w-4 h-4 shrink-0 transition-colors duration-200 ${on ? "text-accent-fg" : "text-fg-muted"}`}
                                />
                                <span className="text-sm font-semibold">{m.label}</span>
                            </span>
                            <span className={HELP_CLASS}>{m.title}</span>
                            <AnimatePresence>
                                {on && (
                                    <motion.span
                                        className="absolute top-2.5 right-2.5"
                                        initial={{ opacity: 0, scale: 0.4 }}
                                        animate={{ opacity: 1, scale: 1 }}
                                        exit={{ opacity: 0, scale: 0.4 }}
                                        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                                    >
                                        <CheckIcon className="w-3 h-3 text-accent-fg" strokeWidth={3} />
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </button>
                    );
                })}
                <button
                    type="button"
                    role="radio"
                    aria-checked={!value.method}
                    disabled={disabled}
                    onClick={() => pick("")}
                    className={`${CARD} border-dashed ${
                        !value.method
                            ? "border-line-emphasis bg-muted text-fg"
                            : "border-line-strong text-fg-subtle hover:border-line-emphasis"
                    }`}
                >
                    <span className="flex items-center gap-2">
                        <XIcon className="w-4 h-4 shrink-0" />
                        <span className="text-sm font-semibold">Not recorded</span>
                    </span>
                    <span className={HELP_CLASS}>Leave it blank</span>
                </button>
            </div>

            {/* The fields below grow into place, and fade in when what they ask for
                changes (a source, "how", or just a note). */}
            <AnimatedHeight className="relative">
                <AnimatePresence initial={false} mode="popLayout">
                    {value.method && (
                        <motion.div
                            key={showSource ? "source" : isOther ? "other" : "note"}
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                            className={`pt-4 grid grid-cols-1 gap-4 ${showSource ? "@3xl:grid-cols-2" : ""}`}
                        >
                            {showSource && (
                                <div className="space-y-1.5">
                                    <label htmlFor="tracker-join-from" className={LABEL_CLASS}>
                                        {value.method === "invite" ? "Invited by a member of" : "Recruited from"}
                                    </label>
                                    <TrackerSelect
                                        id="tracker-join-from"
                                        value={value.from}
                                        onChange={(slug) => set({ from: slug })}
                                        items={items}
                                        exclude={[selfSlug]}
                                        allOption={{ value: "", label: "Not recorded" }}
                                        searchExtras={typedSlug}
                                        searchable
                                        disabled={disabled}
                                        size="md"
                                        className="w-full"
                                    />
                                    <p className={HELP_CLASS}>Optional. Search any tracker, or type a slug for one that's closed.</p>
                                </div>
                            )}
                            <div className="space-y-1.5">
                                <label htmlFor="tracker-join-note" className={LABEL_CLASS}>
                                    {isOther ? "How" : "Note"}
                                </label>
                                <input
                                    id="tracker-join-note"
                                    type="text"
                                    value={value.note}
                                    disabled={disabled}
                                    onChange={(e) => set({ note: e.target.value })}
                                    placeholder={isOther ? "e.g. seedbox promotion" : "Optional"}
                                    className={INPUT_CLASS}
                                />
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </AnimatedHeight>
        </div>
    );
}
