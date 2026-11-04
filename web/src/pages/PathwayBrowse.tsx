import { PathwaysPageHeader } from "../components/pathways/PathwaysPageHeader";
import { TrackerDirectory } from "../components/pathways/TrackerDirectory";

export function PathwayBrowse() {
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <PathwaysPageHeader title="Browse trackers" subtitle="Every tracker in the pathways dataset, with where its invites lead." />
            <TrackerDirectory />
        </div>
    );
}
