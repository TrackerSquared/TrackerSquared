import { PathwaysPageHeader } from "../components/pathways/PathwaysPageHeader";
import { RouteSearch } from "../components/pathways/RouteSearch";

export function PathwayRoutes() {
    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
            <PathwaysPageHeader
                title="Find a route"
                subtitle="The fastest way into a tracker through official invite threads, using your progress on the trackers you're in."
            />
            <RouteSearch />
        </div>
    );
}
