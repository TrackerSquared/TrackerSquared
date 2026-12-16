import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { queries } from "../api/queries";
import { useDefinitions } from "./useDefinitions";
import { joinSourceName } from "../utils/join";

// Names a join's source slug: your tracker, else its definition, else the slug.
export function useJoinSourceName(): (slug: string) => string {
    const { data: trackers } = useQuery(queries.trackers.list());
    const { definitions } = useDefinitions();
    return useCallback((slug: string) => joinSourceName(slug, trackers ?? [], definitions), [trackers, definitions]);
}
