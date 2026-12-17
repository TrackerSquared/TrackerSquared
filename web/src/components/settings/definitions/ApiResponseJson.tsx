import type { ReactNode } from "react";
import type { ApiPreview } from "./useApiPreview";
import { JsonTree, type JsonTreeMapping } from "./JsonTree";
import { Button } from "../../ui/Button";
import { CodeBracketIcon } from "../../ui/icons";

interface ApiResponseJsonProps {
    preview: ApiPreview;
    activeStepIndex: number;
    // Every step's id and name, in order, for naming steps this one needs.
    stepIds: string[];
    stepNames: string[];
    setActiveStepIndex: (idx: number) => void;
    mapping: JsonTreeMapping | undefined;
    // Test this step: fetch it, or open the Test popup when there's nowhere
    // set to fetch from.
    onTest: () => void;
    // Opens the Test popup, to change where to fetch from.
    onChooseSource: () => void;
}

// The step's fetched response as the tracker sent it, with each value ready to
// fill one of the step's fields. Until there's one, it says how to get one.
export function ApiResponseJson({ preview, activeStepIndex, stepIds, stepNames, setActiveStepIndex, mapping, onTest, onChooseSource }: ApiResponseJsonProps) {
    const run = preview.runFor(activeStepIndex);
    const running = preview.runningSince !== null;

    if (!run) {
        const plan = preview.plan;
        const before = plan && "indices" in plan ? plan.indices.filter((i) => i !== activeStepIndex) : [];
        return (
            <Empty
                title="No response yet"
                action={
                    <Button variant="primary" onClick={onTest} busy={running} disabled={running}>
                        {running ? "Fetching..." : "Test this step"}
                    </Button>
                }
            >
                <p>Test this step to see exactly what the tracker sends back, then pick values from it to fill the step's fields.</p>
                <p>
                    {preview.sourceLabel ? (
                        <>
                            Fetches from <span className="font-semibold text-fg-secondary">{preview.sourceLabel}</span>.{" "}
                            <button type="button" onClick={onChooseSource} className="font-semibold text-accent-fg hover:text-accent-strong cursor-pointer">
                                Change
                            </button>
                        </>
                    ) : (
                        "First choose a tracker you've added, or a URL and API key, to fetch from."
                    )}
                </p>
                {plan && "error" in plan ? (
                    <p className="text-danger-fg">{plan.error}</p>
                ) : (
                    before.length > 0 && <p>Runs {before.map((i) => `'${stepNames[i]}'`).join(", then ")} first, for the variables this step uses.</p>
                )}
            </Empty>
        );
    }

    const step = run.fetched;
    if (!step) {
        // The step it needed whose run failed, so this one was never sent.
        const failedIndex = run.deps
            .map((dep) => stepIds.indexOf(dep.id))
            .find((i) => {
                const fetched = preview.runFor(i)?.fetched;
                return i >= 0 && (!fetched || fetched.error !== undefined);
            });
        return (
            <Empty
                title="This step wasn't sent"
                action={
                    failedIndex !== undefined && (
                        <Button onClick={() => setActiveStepIndex(failedIndex)}>Go to '{stepNames[failedIndex]}'</Button>
                    )
                }
            >
                <p>
                    {failedIndex !== undefined
                        ? `'${stepNames[failedIndex]}', which this step needs, failed first. Its response says why.`
                        : "A step this one needs failed first. That step's response says why."}
                </p>
            </Empty>
        );
    }

    if (step.json !== undefined) {
        return (
            // Scrolls only when the response is taller than most of the screen.
            <div className="max-h-[80vh] overflow-auto rounded-xl border border-line bg-well p-3">
                <JsonTree value={step.json} mapping={mapping} />
            </div>
        );
    }
    if (step.text !== undefined) {
        return (
            <div className="space-y-1.5">
                <p className="text-2xs text-fg-muted">The tracker didn't send JSON, so no fields can be read from this step.</p>
                <pre className="max-h-[80vh] overflow-auto rounded-xl border border-line bg-well p-3 text-xs font-mono text-fg-secondary whitespace-pre-wrap break-all">
                    {step.text || "(empty)"}
                </pre>
            </div>
        );
    }
    return <Empty title="Nothing came back">The tracker sent an empty response for this step.</Empty>;
}

// Tall enough for the Test popup, which opens over it, to fit inside, so the
// page doesn't need to scroll to show the popup.
function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
    return (
        <div className="min-h-[24rem] p-8 rounded-xl border border-dashed border-line-strong bg-well/50 flex flex-col items-center justify-center text-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent-fg border border-accent-line flex items-center justify-center">
                <CodeBracketIcon className="w-5 h-5" />
            </div>
            <div className="space-y-2 max-w-md">
                <h6 className="text-sm font-bold text-fg">{title}</h6>
                <div className="text-xs text-fg-muted space-y-1.5">{children}</div>
            </div>
            {action}
        </div>
    );
}
