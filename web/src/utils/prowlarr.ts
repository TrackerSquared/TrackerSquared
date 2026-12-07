// What to tell the user when testing Prowlarr's URL and API key fails, by the
// server's status and message. A 400 carries the server's own reason (no API
// key, Prowlarr refusing the request), so that is shown as it is.
export function prowlarrTestErrorText(status: number | undefined, message: string | undefined): string {
    switch (status) {
        case 400:
            return message || "Prowlarr rejected the request.";
        case 403:
            return "Prowlarr rejected the API key.";
        case 502:
            if (message === "url did not respond as prowlarr") {
                return "Something answered at that URL, but it isn't Prowlarr. Check the address and port.";
            }
            return "Couldn't reach Prowlarr. Check the URL and that Prowlarr is running.";
        default:
            return "Something went wrong talking to Prowlarr.";
    }
}
