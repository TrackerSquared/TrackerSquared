import { queryKeys } from "../../api/queryKeys";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getSyncProfiles, getAllIndexers, getProwlarrCredentials } from "../../api/prowlarr";
import { getQuiCredentials, getQuiConfigurations } from "../../api/qui";
import type { ProwlarrSyncProfile, ProwlarrIndexer, ProwlarrCredentials } from "../../types/prowlarr";
import type { QuiCredentials, QuiConfigurations } from "../../types/qui";
import { ProwlarrConfigDrawer } from "./ProwlarrConfigDrawer";
import { QuiConfigDrawer } from "./QuiConfigDrawer";
import { RefreshButton } from "../common/RefreshButton";
import { IntegrationCard } from "./IntegrationCard";
import { SettingsPanelHeader } from "./SettingsPanelHeader";

// Each integration's saved credentials and whether the instance answers.
// An unreachable instance is a status to show, not a failed load.
interface ProwlarrStatus {
    credentials: ProwlarrCredentials | null;
    connected: boolean;
    profiles: ProwlarrSyncProfile[];
    indexers: ProwlarrIndexer[];
    errorMessage: string | null;
}

interface QuiStatus {
    credentials: QuiCredentials | null;
    connected: boolean;
    configurations: QuiConfigurations;
    errorMessage: string | null;
}

async function loadProwlarrStatus(): Promise<ProwlarrStatus> {
    const credentials = await getProwlarrCredentials();
    if (!credentials?.url) {
        return { credentials, connected: false, profiles: [], indexers: [], errorMessage: null };
    }
    try {
        const [profiles, indexers] = await Promise.all([getSyncProfiles(), getAllIndexers()]);
        return { credentials, connected: true, profiles, indexers, errorMessage: null };
    } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : "Unable to reach Prowlarr instance";
        return { credentials, connected: false, profiles: [], indexers: [], errorMessage };
    }
}

async function loadQuiStatus(): Promise<QuiStatus> {
    const credentials = await getQuiCredentials();
    if (!credentials?.url) {
        return { credentials, connected: false, configurations: {}, errorMessage: null };
    }
    try {
        const configurations = await getQuiConfigurations();
        return { credentials, connected: true, configurations, errorMessage: null };
    } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : "Unable to reach qui instance";
        return { credentials, connected: false, configurations: {}, errorMessage };
    }
}

// `embedded` leaves out the tab's title row, for showing the cards inside
// another page (the welcome wizard) that has its own heading.
export function IntegrationsSettingsPanel({ embedded = false }: { embedded?: boolean }) {
    const prowlarrQuery = useQuery({ queryKey: queryKeys.prowlarr.status(), queryFn: loadProwlarrStatus, staleTime: 30_000 });
    const quiQuery = useQuery({ queryKey: queryKeys.qui.status(), queryFn: loadQuiStatus, staleTime: 30_000 });
    const [isProwlarrDrawerOpen, setIsProwlarrDrawerOpen] = useState(false);
    const [isQuiDrawerOpen, setIsQuiDrawerOpen] = useState(false);

    // "Checking..." only until the first answer; a recheck keeps showing it.
    const prowlarrLoading = prowlarrQuery.isLoading;
    const prowlarrCredentials = prowlarrQuery.data?.credentials ?? null;
    // null while unknown, so the badge doesn't claim either way.
    const prowlarrConnected = prowlarrQuery.data?.connected ?? (prowlarrQuery.error ? false : null);
    const profiles = prowlarrQuery.data?.profiles ?? [];
    const indexers = prowlarrQuery.data?.indexers ?? [];
    const prowlarrErrorMessage = prowlarrQuery.error?.message ?? prowlarrQuery.data?.errorMessage ?? null;

    const quiLoading = quiQuery.isLoading;
    const quiCredentials = quiQuery.data?.credentials ?? null;
    const quiConnected = quiQuery.data?.connected ?? (quiQuery.error ? false : null);
    const quiConfigurations = quiQuery.data?.configurations ?? {};
    const quiErrorMessage = quiQuery.error?.message ?? quiQuery.data?.errorMessage ?? null;

    const handleRefresh = () => {
        prowlarrQuery.refetch();
        quiQuery.refetch();
    };

    const isProwlarrConfigured = Boolean(prowlarrCredentials && prowlarrCredentials.url);
    const isQuiConfigured = Boolean(quiCredentials && quiCredentials.url);
    const isAnyLoading = prowlarrQuery.isFetching || quiQuery.isFetching;

    return (
        <div className="space-y-6">
            {!embedded && (
                <SettingsPanelHeader
                    title="Integrations"
                    subtitle="Services Tracker Squared can talk to."
                    actions={<RefreshButton onClick={handleRefresh} busy={isAnyLoading} what="integration status" />}
                />
            )}

            <IntegrationCard
                logo="prowlarr"
                name="Prowlarr"
                description="Keeps your Prowlarr indexers in step with your trackers."
                state={{
                    loading: prowlarrLoading,
                    configured: isProwlarrConfigured,
                    connected: prowlarrConnected,
                    url: prowlarrCredentials?.url,
                    errorMessage: prowlarrErrorMessage,
                }}
                open={isProwlarrDrawerOpen}
                onOpenChange={setIsProwlarrDrawerOpen}
            >
                <ProwlarrConfigDrawer
                    currentUrl={prowlarrCredentials?.url || ""}
                    hasExistingCredentials={isProwlarrConfigured}
                    connected={prowlarrConnected}
                    profiles={profiles}
                    indexerCount={indexers.length}
                    onSaveSuccess={async () => {
                        await prowlarrQuery.refetch();
                        setIsProwlarrDrawerOpen(false);
                    }}
                    onDeleteSuccess={async () => {
                        await prowlarrQuery.refetch();
                        setIsProwlarrDrawerOpen(false);
                    }}
                    onCollapse={() => setIsProwlarrDrawerOpen(false)}
                />
            </IntegrationCard>

            <IntegrationCard
                logo="qui"
                name="qui"
                description="Reads seeding size, torrent counts and traffic from your qBittorrent clients."
                state={{
                    loading: quiLoading,
                    configured: isQuiConfigured,
                    connected: quiConnected,
                    url: quiCredentials?.url,
                    errorMessage: quiErrorMessage,
                }}
                open={isQuiDrawerOpen}
                onOpenChange={setIsQuiDrawerOpen}
            >
                <QuiConfigDrawer
                    currentUrl={quiCredentials?.url || ""}
                    hasExistingCredentials={isQuiConfigured}
                    connected={quiConnected}
                    configurationsCount={Object.keys(quiConfigurations).length}
                    configurations={quiConfigurations}
                    onSaveSuccess={async () => {
                        await quiQuery.refetch();
                    }}
                    onDeleteSuccess={async () => {
                        await quiQuery.refetch();
                        setIsQuiDrawerOpen(false);
                    }}
                    onCollapse={() => setIsQuiDrawerOpen(false)}
                />
            </IntegrationCard>
        </div>
    );
}
