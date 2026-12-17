import { useImperativeHandle, useState, type Ref } from "react";
import { updateTracker } from "../../api/tracker";
import { getApiErrorMessage } from "../../api/client";
import { useDefinitions } from "../../hooks/useDefinitions";
import type { Tracker } from "../../types/tracker";
import { TrackerDetailsFields } from "./TrackerDetailsFields";
import { detailsFromTracker, toUpdateInput, validateDetails, type TrackerDetailsValue } from "./trackerDetails";
import { Alert } from "../../components/ui/Alert";

// Lets the edit drawer's footer save the details.
export interface TrackerDetailsSectionHandle {
    // Resolves true when saved; shows its own error otherwise.
    save: () => Promise<boolean>;
}

interface TrackerDetailsSectionProps {
    tracker: Tracker;
    disabled?: boolean;
    ref?: Ref<TrackerDetailsSectionHandle>;
}

// A tracker's identity and status, saved by the drawer's Save button.
export function TrackerDetailsSection({ tracker, disabled = false, ref }: TrackerDetailsSectionProps) {
    const { definitions } = useDefinitions();
    const [value, setValue] = useState<TrackerDetailsValue>(() => detailsFromTracker(tracker));
    const [error, setError] = useState<string | null>(null);

    const save = async (): Promise<boolean> => {
        setError(null);
        const invalid = validateDetails(value);
        if (invalid) {
            setError(invalid);
            return false;
        }
        try {
            await updateTracker(tracker.slug, toUpdateInput(value, true, detailsFromTracker(tracker)));
            return true;
        } catch (err) {
            setError(getApiErrorMessage(err, "Failed to update tracker. Please verify your inputs."));
            return false;
        }
    };

    useImperativeHandle(ref, () => ({ save }));

    return (
        <div className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <TrackerDetailsFields
                value={value}
                onChange={setValue}
                definitions={definitions}
                lockDefinition
                disabled={disabled}
            />
        </div>
    );
}
