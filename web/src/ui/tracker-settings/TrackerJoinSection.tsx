import { useImperativeHandle, useState, type Ref } from "react";
import { updateTracker } from "../../api/tracker";
import { getApiErrorMessage } from "../../api/client";
import type { Tracker } from "../../types/tracker";
import { Alert } from "../../components/ui/Alert";
import { TrackerJoinFields } from "./TrackerJoinFields";
import { joinChanged, joinFormFrom, joinToInput, validateJoin, type JoinFormValue } from "./trackerJoin";

// Lets the edit drawer's footer save how the tracker was joined.
export interface TrackerJoinSectionHandle {
    // Resolves true when saved (or nothing changed); shows its own error otherwise.
    save: () => Promise<boolean>;
}

interface TrackerJoinSectionProps {
    tracker: Tracker;
    ref?: Ref<TrackerJoinSectionHandle>;
}

// How the tracker was joined, saved by the drawer's Save button.
export function TrackerJoinSection({ tracker, ref }: TrackerJoinSectionProps) {
    const [value, setValue] = useState<JoinFormValue>(() => joinFormFrom(tracker.join));
    // What the server has, so a second Save after a successful one sends nothing.
    const [saved, setSaved] = useState(tracker.join);
    const [error, setError] = useState<string | null>(null);

    const save = async (): Promise<boolean> => {
        setError(null);
        if (!joinChanged(saved, value)) return true;
        const invalid = validateJoin(value, tracker.slug);
        if (invalid) {
            setError(invalid);
            return false;
        }
        const join = joinToInput(value);
        try {
            await updateTracker(tracker.slug, { join });
            setSaved(join);
            return true;
        } catch (err) {
            setError(getApiErrorMessage(err, "Couldn't save how you joined."));
            return false;
        }
    };

    useImperativeHandle(ref, () => ({ save }));

    return (
        <div className="space-y-4">
            {error && <Alert tone="error">{error}</Alert>}
            <TrackerJoinFields value={value} onChange={setValue} selfSlug={tracker.slug} />
        </div>
    );
}
