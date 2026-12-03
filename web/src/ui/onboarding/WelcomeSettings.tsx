import { NotificationsSettingsPanel } from "../../components/settings/NotificationsSettingsPanel";
import { UpdateCheckChoice } from "./UpdateCheckChoice";

// The welcome wizard's Settings step: general settings (update checks), then
// webhooks.
export function WelcomeSettings() {
    return (
        <div className="space-y-6">
            <UpdateCheckChoice />
            <NotificationsSettingsPanel embedded />
        </div>
    );
}
