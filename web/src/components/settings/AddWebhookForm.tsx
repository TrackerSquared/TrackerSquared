import { useState } from "react";
import { addWebhook } from "../../api/settings";
import { getApiErrorMessage } from "../../api/client";
import { Button } from "../ui/Button";
import { Alert } from "../ui/Alert";
import { HELP_CLASS, inputClass } from "../ui/formStyles";
import { Collapse, DisclosureToggle } from "../common/Disclosure";

// Shoutrrr URL shapes for the common services. Clicking one fills the URL box.
const URL_FORMATS = [
    { service: "Discord", example: "discord://token@webhookid" },
    { service: "Telegram", example: "telegram://token@chatid" },
    { service: "Gotify", example: "gotify://host/token" },
    { service: "Slack", example: "slack://token-a/token-b/token-c" },
    { service: "Any HTTP endpoint", example: "generic+https://host/path" },
];

interface AddWebhookFormProps {
    onSaved: () => void;
    onCancel: () => void;
}

export function AddWebhookForm({ onSaved, onCancel }: AddWebhookFormProps) {
    const [name, setName] = useState("");
    const [url, setUrl] = useState("");
    const [showFormats, setShowFormats] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        const cleanName = name.trim();
        const cleanUrl = url.trim();
        if (!cleanName || !cleanUrl) {
            setErrorMsg("Enter a name and a URL.");
            return;
        }
        setIsSaving(true);
        try {
            await addWebhook({ name: cleanName, url: cleanUrl });
            setName("");
            setUrl("");
            onSaved();
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Couldn't add the webhook."));
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <form
            onSubmit={handleSubmit}
            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 space-y-4"
        >
            {errorMsg && (
                <Alert tone="error" onDismiss={() => setErrorMsg(null)}>
                    {errorMsg}
                </Alert>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Name</span>
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Discord alerts"
                        className={`${inputClass("md")} w-full`}
                    />
                </label>
                <label className="space-y-1 sm:col-span-2">
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">URL</span>
                    <input
                        type="text"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="discord://token@webhookid"
                        className={`${inputClass("md")} w-full font-mono`}
                    />
                </label>
            </div>

            <div className="space-y-2">
                <DisclosureToggle open={showFormats} onToggle={() => setShowFormats((v) => !v)}>
                    URL formats
                </DisclosureToggle>
                <Collapse open={showFormats}>
                    <div className="space-y-2">
                        <p className={HELP_CLASS}>
                            URLs use{" "}
                            <a
                                href="https://containrrr.dev/shoutrrr/latest/services/overview/"
                                target="_blank"
                                rel="noreferrer"
                                className="font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                                Shoutrrr's format
                            </a>
                            , which covers many more services. Click one to start from it.
                        </p>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {URL_FORMATS.map((f) => (
                                <li key={f.service}>
                                    <button
                                        type="button"
                                        onClick={() => setUrl(f.example)}
                                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-left cursor-pointer transition-colors"
                                    >
                                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{f.service}</span>
                                        <code className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{f.example}</code>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                </Collapse>
            </div>

            <div className="flex items-center justify-end gap-2">
                <Button onClick={onCancel}>Cancel</Button>
                <Button variant="primary" type="submit" busy={isSaving}>
                    Add webhook
                </Button>
            </div>
        </form>
    );
}
