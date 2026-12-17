// Which earlier steps a step needs. A step only needs another when its request
// uses a variable that step exports ({{ .Vars.userId }}); the server passes
// exports on to the steps after them in the order it runs them.
import type { StepDef } from "../../../types/tracker.ts";

const VAR_PATTERN = /\.Vars\.([A-Za-z_][A-Za-z0-9_]*)/g;

// The variables a step's request uses, from its headers, query parameters and
// body: the parts the server fills in from templates.
export function varsUsed(step: StepDef): string[] {
    const texts = [
        ...Object.values(step.request.headers ?? {}),
        ...Object.values(step.request.query_params ?? {}),
        step.request.body ?? "",
    ];
    const vars = new Set<string>();
    for (const text of texts) {
        for (const match of text.matchAll(VAR_PATTERN)) vars.add(match[1]);
    }
    return [...vars];
}

// The steps to run, in order, to send step index: it and, for each variable it
// uses, the nearest step before it exporting that variable, with whatever that
// step needs in turn. An error when no step before it exports a variable it uses.
export function stepsNeeded(defs: StepDef[], index: number): { indices: number[] } | { error: string } {
    const needed = new Set<number>();
    const visit = (i: number): string | null => {
        if (needed.has(i)) return null;
        needed.add(i);
        for (const name of varsUsed(defs[i])) {
            let provider = -1;
            for (let j = i - 1; j >= 0; j--) {
                if (defs[j].exports && name in defs[j].exports!) {
                    provider = j;
                    break;
                }
            }
            if (provider === -1) return `Step '${defs[i].name}' uses .Vars.${name}, but no step before it exports ${name}.`;
            const problem = visit(provider);
            if (problem) return problem;
        }
        return null;
    };
    const problem = visit(index);
    if (problem) return { error: problem };
    return { indices: [...needed].sort((a, b) => a - b) };
}
