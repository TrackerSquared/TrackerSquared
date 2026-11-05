import { PageHeader } from "../components/ui/PageHeader";
import { RouteSearch } from "../components/pathways/RouteSearch";
import { PageShell } from "../components/ui/PageShell"

export function PathwayRoutes() {
    return (
        <PageShell>
            <PageHeader
                back
                title="Find a route"
                subtitle="The fastest way into a tracker through official invite threads, using your progress on the trackers you're in."
            />
            <RouteSearch />
        </PageShell>
    );
}
