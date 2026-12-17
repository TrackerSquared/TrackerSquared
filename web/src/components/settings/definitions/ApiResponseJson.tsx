import type { ReactNode } from "react";
import type { ApiPreview } from "./useApiPreview";
import { JsonTree, type JsonTreeMapping } from "./JsonTree";

interface ApiResponseJsonProps {
    preview: ApiPreview;
    activeStepIndex: number;
    mapping: JsonTreeMapping | undefined;
}

// The step's fetched response as the tracker sent it, with each value ready to
// fill one of the step's fields.
export function ApiResponseJson({ preview, activeStepIndex, mapping }: ApiResponseJsonProps) {
    const { result } = preview;
    if (!result) {
        return <Empty>Use Test above to fetch what the tracker sends for this step.</Empty>;
    }
    const step = result.steps[activeStepIndex];
    if (!step) {
        const stoppedAt = result.steps.length < result.sent.length ? result.steps[result.steps.length - 1] : undefined;
        return (
            <Empty>
                {activeStepIndex >= result.sent.length
                    ? "This step wasn't in the last fetch. Fetch again to include it."
                    : `The run stopped at step '${stoppedAt?.name}', so this step wasn't sent.`}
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
    return <Empty>The tracker sent nothing back for this step.</Empty>;
}

function Empty({ children }: { children: ReactNode }) {
    return <div className="p-4 rounded-xl border border-dashed border-line-strong text-center text-xs text-fg-subtle">{children}</div>;
}
