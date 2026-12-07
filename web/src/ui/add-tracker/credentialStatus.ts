import type { CredentialStatus } from "../../types/prowlarr";

// A line under the API key field saying why Prowlarr's key wasn't saved on
// import. Null when it was saved (the field is tagged instead) or the tracker
// needs no key.
export function credentialStatusNote(status: CredentialStatus): string | null {
    switch (status) {
        case "saved":
        case "not_needed":
            return null;
        case "missing":
            return "Prowlarr has no API key for this tracker.";
        case "rejected":
            return "The tracker refused Prowlarr's API key.";
        case "unreachable":
            return "Couldn't reach the tracker to check Prowlarr's API key.";
        case "unexpected":
            return "Prowlarr's key looks like the wrong kind for this tracker.";
        case "failed":
            return "Couldn't save Prowlarr's API key.";
    }
}
