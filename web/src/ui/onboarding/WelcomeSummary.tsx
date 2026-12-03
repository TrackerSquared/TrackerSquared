import { useQuery } from "@tanstack/react-query";
import { queries } from "../../api/queries";
import { SummaryCard, SummaryItem } from "../../components/wizard/SummaryParts";
import type { WelcomeStep } from "./steps";

// What the welcome wizard set up, read back from the server, so it's right
// however it was done (here, in Settings, or in another tab).
export function WelcomeSummary({ onEdit }: { onEdit: (step: WelcomeStep) => void }) {
    const me = useQuery(queries.auth.me());
    const qui = useQuery(queries.qui.configured());
    const prowlarr = useQuery(queries.prowlarr.configured());
    const webhooks = useQuery(queries.webhooks.list());
    const trackers = useQuery(queries.trackers.list());
    const settings = useQuery(queries.settings.general());
    const updates = settings.data?.check_for_updates;
    const trackerCount = trackers.data?.length ?? null;
    const webhookCount = webhooks.data?.length ?? null;

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <SummaryCard title="Account">
                <SummaryItem state="done">{me.data ? `Signed in as ${me.data.username}` : "Signed in"}</SummaryItem>
            </SummaryCard>
            <SummaryCard title="Integrations" onEdit={() => onEdit("integrations")}>
                <SummaryItem state={qui.data ? "done" : "off"}>
                    {qui.data === undefined ? "Checking qui…" : qui.data ? "qui set up" : "qui not set up"}
                </SummaryItem>
                <SummaryItem state={prowlarr.data ? "done" : "off"}>
                    {prowlarr.data === undefined ? "Checking Prowlarr…" : prowlarr.data ? "Prowlarr set up" : "Prowlarr not set up"}
                </SummaryItem>
            </SummaryCard>
            <SummaryCard title="Trackers" onEdit={() => onEdit("trackers")}>
                <SummaryItem state={trackers.error ? "warn" : trackerCount ? "done" : "off"}>
                    {trackers.error
                        ? "Couldn't check trackers"
                        : trackerCount === null
                        ? "Checking trackers…"
                        : trackerCount > 0
                        ? `${trackerCount} tracker${trackerCount === 1 ? "" : "s"} added`
                        : "No trackers yet"}
                </SummaryItem>
            </SummaryCard>
            <SummaryCard title="Settings" onEdit={() => onEdit("settings")}>
                <SummaryItem state={webhooks.error ? "warn" : webhookCount ? "done" : "off"}>
                    {webhooks.error
                        ? "Couldn't check webhooks"
                        : webhookCount === null
                        ? "Checking webhooks…"
                        : webhookCount > 0
                        ? `${webhookCount} webhook${webhookCount === 1 ? "" : "s"}`
                        : "No webhooks"}
                </SummaryItem>
                <SummaryItem state={settings.error ? "warn" : updates ? "done" : "off"}>
                    {settings.error
                        ? "Couldn't load the update setting"
                        : updates === undefined
                        ? "Loading the update setting…"
                        : updates
                        ? "Checking for updates"
                        : "Not checking for updates"}
                </SummaryItem>
            </SummaryCard>
        </div>
    );
}
