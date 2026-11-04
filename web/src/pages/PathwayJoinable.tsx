import { JoinableList } from "../components/pathways/JoinableList";
import { PathwaysPageHeader } from "../components/pathways/PathwaysPageHeader";

export function PathwayJoinable() {
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <PathwaysPageHeader title="Joinable now" subtitle="Every invite you can apply for now, from the trackers you're in." />
            <JoinableList />
        </div>
    );
}
