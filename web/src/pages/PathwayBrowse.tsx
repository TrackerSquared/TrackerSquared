import { PageHeader } from "../components/ui/PageHeader";
import { TrackerDirectory } from "../components/pathways/TrackerDirectory";
import { PageShell } from "../components/ui/PageShell"

export function PathwayBrowse() {
    return (
        <PageShell>
            <PageHeader back title="Browse trackers" subtitle="Every tracker in the pathways dataset, with where its invites lead." />
            <TrackerDirectory />
        </PageShell>
    );
}
