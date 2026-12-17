import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../../../api/queries";
import { previewFetch, previewProcess } from "../../../api/definitions";
import { getApiErrorMessage } from "../../../api/client";
import type { StepDef } from "../../../types/tracker";
import type { PreviewFetchStep, PreviewProcessStep, PreviewSource } from "../../../types/definitionPreview";
import { formToCustomMetrics, type CustomMetricDefFormItem } from "../../../utils/definitions";
import { formStepsToDefs, type StepFormState } from "./definitionTypes";
import { stepsNeeded, varsUsed } from "./stepDependencies";

export type SourceMode = "tracker" | "url";

// The last fetch of one step.
export interface StepRun {
    // The step as it was sent.
    sent: StepDef;
    // What the tracker sent back. Missing when a step it needed failed first,
    // so it was never sent.
    fetched?: PreviewFetchStep;
    // The steps run before it for the variables it uses, by step id, with
    // their requests as sent.
    deps: { id: string; request: string }[];
    // The variables those steps exported, which filled in its request.
    vars: Record<string, string>;
}

interface UseApiPreviewArgs {
    steps: StepFormState[];
    activeStepIndex: number;
    customMetrics: CustomMetricDefFormItem[];
    // The definition being edited, or null for a new one. A tracker using it is
    // offered first, since it already has the right URL and credentials.
    definitionSlug: string | null;
    defaultUrls: string[];
}

// Processing waits this long after the last edit, so typing a path doesn't
// send a request per key.
const PROCESS_DELAY_MS = 400;

function draftSteps(steps: StepFormState[], customMetrics: CustomMetricDefFormItem[]): { defs: StepDef[] } | { error: string } {
    try {
        return { defs: formStepsToDefs(steps, formToCustomMetrics(customMetrics)) };
    } catch (err) {
        return { error: err instanceof Error ? err.message : "The steps aren't complete." };
    }
}

// Testing a draft definition's steps against a tracker: where to fetch from,
// the last fetch of each step, and what the server reads from them with the
// steps as they are now. Held by the definition editor, so it lasts while the
// definition is open, across its tabs and views, until reset.
// Fetching a step runs only the earlier steps whose exports it uses.
export function useApiPreview({ steps, activeStepIndex, customMetrics, definitionSlug, defaultUrls }: UseApiPreviewArgs) {
    const { data: trackers } = useQuery(queries.trackers.list());
    const ownTracker = trackers?.find((t) => t.slug === definitionSlug);
    // Trackers on this definition first, then the rest by name.
    const trackerItems = [...(trackers ?? [])]
        .sort((a, b) => Number(b.slug === definitionSlug) - Number(a.slug === definitionSlug) || a.name.localeCompare(b.name))
        .map((t) => ({ value: t.slug, name: t.name, slug: t.slug, description: t.url }));

    // Until chosen, a tracker on this definition if there is one, else a URL.
    const [chosenMode, setMode] = useState<SourceMode | null>(null);
    const mode: SourceMode = chosenMode ?? (ownTracker ? "tracker" : "url");
    const [chosenTracker, setTrackerSlug] = useState<string | null>(null);
    const trackerSlug = chosenTracker ?? ownTracker?.slug ?? "";
    // Until typed, the definition's first default URL.
    const [chosenBaseUrl, setBaseUrl] = useState<string | null>(null);
    const baseUrl = chosenBaseUrl ?? defaultUrls.find((u) => u.trim()) ?? "";
    const [username, setUsername] = useState("");
    const [apiKey, setApiKey] = useState("");

    // The last fetch of each step, by step id, so they survive steps being
    // added, removed or switched between.
    const [runs, setRuns] = useState<Record<string, StepRun>>({});
    const [error, setError] = useState<string | null>(null);
    const [runningSince, setRunningSince] = useState<number | null>(null);
    // Bumped by reset, so a fetch still running for the definition that was
    // left doesn't land in the next one.
    const generationRef = useRef(0);

    // The draft as it is now, for processing and for spotting stale responses.
    const draft = useMemo(() => draftSteps(steps, customMetrics), [steps, customMetrics]);
    const draftDefs = "defs" in draft ? draft.defs : null;

    // The steps fetching the current one would run, or why it can't be fetched.
    // None while there's no current step: the editor holds this hook before a
    // definition's steps are in, and for one with no steps.
    const plan = draftDefs?.[activeStepIndex] ? stepsNeeded(draftDefs, activeStepIndex) : null;

    // Every fetched step with a JSON body, with the step as it is now, for
    // processing. The key changes only when what would be processed changes.
    const processKey = useMemo(() => {
        if (!draftDefs) return null;
        const items = steps.flatMap((s, i) => {
            const body = runs[s.id]?.fetched?.json;
            return body === undefined ? [] : [{ id: s.id, def: draftDefs[i], body }];
        });
        return items.length > 0 ? JSON.stringify(items) : null;
    }, [steps, draftDefs, runs]);
    const [processed, setProcessed] = useState<Record<string, PreviewProcessStep>>({});
    const [processError, setProcessError] = useState<string | null>(null);

    useEffect(() => {
        if (processKey === null) return;
        const items = JSON.parse(processKey) as { id: string; def: StepDef; body: unknown }[];
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const read = await previewProcess(
                    items.map((item) => item.def),
                    items.map((item) => item.body),
                );
                if (cancelled) return;
                setProcessed(Object.fromEntries(items.map((item, i) => [item.id, read[i]])));
                setProcessError(null);
            } catch (err) {
                if (!cancelled) setProcessError(getApiErrorMessage(err, "Couldn't read the fields from the responses."));
            }
        }, PROCESS_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [processKey]);

    // Why the response for step i no longer matches the draft: its request
    // changed, it now needs different steps, one of those changed, or one now
    // exports a different value for a variable it uses. Any of these means it
    // would be sent differently now.
    const staleReason = (i: number): string | null => {
        const run = runs[steps[i]?.id];
        if (!run?.fetched || !draftDefs) return null;
        if (JSON.stringify(draftDefs[i].request) !== JSON.stringify(run.sent.request)) return "its request has changed";

        const needed = stepsNeeded(draftDefs, i);
        if ("error" in needed) return needed.error;
        const neededIds = needed.indices.filter((j) => j !== i).map((j) => steps[j].id);
        if (neededIds.join() !== run.deps.map((d) => d.id).join()) return "the steps it needs have changed";

        // The variables its needed steps export with the steps as they are now,
        // merged in order as the server does, so the nearest one wins.
        const varsNow: Record<string, string> = {};
        for (const dep of run.deps) {
            const j = steps.findIndex((s) => s.id === dep.id);
            if (JSON.stringify(draftDefs[j].request) !== dep.request) return `step '${draftDefs[j].name}' has changed`;
            Object.assign(varsNow, processed[dep.id]?.exports ?? {});
        }
        // Only known once those steps are processed.
        if (run.deps.every((dep) => processed[dep.id])) {
            const changed = varsUsed(draftDefs[i]).find((v) => varsNow[v] !== run.vars[v]);
            if (changed) return `.Vars.${changed} would now be different`;
        }
        return null;
    };

    // Fetches the current step, running first only the steps it needs.
    // Resolves true when the tracker was asked; false when the input or the
    // request failed.
    const runFetch = async (): Promise<boolean> => {
        setError(null);
        if (!draftDefs) {
            setError("error" in draft ? draft.error : "The steps aren't complete.");
            return false;
        }
        if (!plan || "error" in plan) {
            setError(plan && "error" in plan ? plan.error : "The steps aren't complete.");
            return false;
        }
        let source: PreviewSource;
        if (mode === "tracker") {
            if (!trackerSlug) {
                setError("Choose a tracker to fetch from.");
                return false;
            }
            source = { tracker_slug: trackerSlug };
        } else {
            if (!baseUrl.trim() || !apiKey.trim()) {
                setError("Enter the tracker's URL and an API key to sign in with.");
                return false;
            }
            const credentials: { username?: string; api_key: string } = { api_key: apiKey.trim() };
            if (username.trim()) credentials.username = username.trim();
            source = { base_url: baseUrl.trim(), credentials };
        }

        const indices = plan.indices;
        const sent = indices.map((i) => draftDefs[i]);
        const generation = generationRef.current;
        setRunningSince(Date.now());
        try {
            const fetched = await previewFetch(source, sent);
            if (generation !== generationRef.current) return false;
            // Each step in the run records the steps before it that it needed,
            // and the variables they exported, as this run had them.
            const next: Record<string, StepRun> = {};
            indices.forEach((i, k) => {
                const needed = stepsNeeded(draftDefs, i);
                const depIndices = "indices" in needed ? needed.indices.filter((j) => j !== i) : [];
                const vars: Record<string, string> = {};
                for (const j of depIndices) Object.assign(vars, fetched[indices.indexOf(j)]?.exports ?? {});
                next[steps[i].id] = {
                    sent: sent[k],
                    fetched: fetched[k],
                    deps: depIndices.map((j) => ({ id: steps[j].id, request: JSON.stringify(draftDefs[j].request) })),
                    vars,
                };
            });
            setRuns((prev) => ({ ...prev, ...next }));
            return true;
        } catch (err) {
            if (generation === generationRef.current) setError(getApiErrorMessage(err, "Couldn't fetch the responses."));
            return false;
        } finally {
            if (generation === generationRef.current) setRunningSince(null);
        }
    };

    // Forgets everything: the fetches, what was read from them, and where to
    // fetch from, including a typed API key. For leaving a definition.
    const reset = useCallback(() => {
        generationRef.current++;
        setMode(null);
        setTrackerSlug(null);
        setBaseUrl(null);
        setUsername("");
        setApiKey("");
        setRuns({});
        setProcessed({});
        setProcessError(null);
        setError(null);
        setRunningSince(null);
        // The setters never change; listed for the React compiler's lint.
    }, [setMode, setTrackerSlug, setBaseUrl, setUsername, setApiKey]);

    // What fetching would use, for saying so, or null while it isn't set up
    // yet: no tracker chosen, or no URL or API key typed.
    const sourceLabel =
        mode === "tracker"
            ? (trackerItems.find((t) => t.value === trackerSlug)?.name ?? null)
            : baseUrl.trim() && apiKey.trim()
              ? baseUrl.trim().replace(/^https?:\/\//, "")
              : null;

    return {
        sourceLabel,
        trackerItems,
        mode,
        setMode,
        trackerSlug,
        setTrackerSlug,
        baseUrl,
        setBaseUrl,
        username,
        setUsername,
        apiKey,
        setApiKey,
        // The step indices fetching the current step runs, in order, or why it can't.
        plan,
        runFetch,
        runningSince,
        error,
        // The last fetch of a step, by its index now.
        runFor: (i: number): StepRun | undefined => runs[steps[i]?.id],
        hasRuns: Object.keys(runs).length > 0,
        // Why what the server reads can't be shown: the draft is incomplete, or processing failed.
        processProblem: "error" in draft ? `Can't check yet: ${draft.error}` : processError,
        processedFor: (i: number): PreviewProcessStep | undefined => processed[steps[i]?.id],
        staleReason,
        reset,
    };
}

export type ApiPreview = ReturnType<typeof useApiPreview>;
