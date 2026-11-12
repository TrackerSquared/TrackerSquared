// The welcome wizard's steps, in order. "account" is always done by the time
// the wizard opens (it's the setup form), so it shows ticked and can't be
// revisited.
export type WelcomeStep = "account" | "integrations" | "trackers" | "notifications" | "done";

export const WELCOME_STEPS: readonly WelcomeStep[] = ["account", "integrations", "trackers", "notifications", "done"];

export const WELCOME_STEP_TEXT: Record<WelcomeStep, { label: string; title: string; description: string }> = {
    account: {
        label: "Account",
        title: "Account",
        description: "Your account is set up.",
    },
    integrations: {
        label: "Integrations",
        title: "Connect your services",
        description:
            "qui reads seeding stats from your torrent clients, and Prowlarr can keep its indexers in step with your trackers. Both are optional.",
    },
    trackers: {
        label: "Trackers",
        title: "Add your trackers",
        description: "Set up each tracker you use. Each one opens the add tracker wizard, then comes back here for the next.",
    },
    notifications: {
        label: "Notifications",
        title: "Get notified",
        description: "Every notification the app creates is also sent to each webhook here, such as a Discord channel or ntfy topic. Optional.",
    },
    done: {
        label: "Done",
        title: "You're all set",
        description: "Here's what's set up. Anything can be changed later in Settings.",
    },
};
