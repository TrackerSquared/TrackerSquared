import { useQuery } from "@tanstack/react-query"
import { queries } from "../api/queries"

export interface Integrations {
    // undefined while checking. A failed check counts as connected, so a
    // passing error doesn't make the integration vanish.
    qui: boolean | undefined
    prowlarr: boolean | undefined
}

// Which of the global integrations are connected in Settings → Integrations.
// Screens about one tracker only offer the ones that are.
export function useIntegrations(): Integrations {
    const { data: qui } = useQuery(queries.qui.configured())
    const { data: prowlarr } = useQuery(queries.prowlarr.configured())
    return { qui, prowlarr }
}
