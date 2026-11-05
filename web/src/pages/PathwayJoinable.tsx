import { JoinableList } from "../components/pathways/JoinableList";
import { PageHeader } from "../components/ui/PageHeader";
import { PageShell } from "../components/ui/PageShell"

export function PathwayJoinable() {
    return (
        <PageShell>
            <PageHeader back title="Joinable now" subtitle="Every invite you can apply for now, from the trackers you're in." />
            <JoinableList />
        </PageShell>
    );
}
