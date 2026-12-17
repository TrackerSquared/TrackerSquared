import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon, DownloadIcon, XIcon } from "../../ui/icons";

interface YamlActionsProps {
    yaml: string;
    // The definition's slug, for the file name. Read from the YAML when not given.
    slug: string | null;
}

const ICON_BUTTON = "inline-flex items-center justify-center w-8 h-8 rounded-lg border border-line-strong bg-surface cursor-pointer transition-colors hover:bg-muted";

// Copy and download for the YAML editor, as icons. Copying shows a tick for a
// moment, as other confirmations do; a failed copy shows a cross instead.
export function YamlActions({ yaml, slug }: YamlActionsProps) {
    const [copied, setCopied] = useState<"ok" | "failed" | null>(null);

    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(null), 2000);
        return () => clearTimeout(timer);
    }, [copied]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(yaml);
            setCopied("ok");
        } catch {
            setCopied("failed");
        }
    };

    // Downloads what's in the editor, saved or not.
    const download = () => {
        const name = slug ?? /^slug:\s*["']?([a-z0-9_-]+)/m.exec(yaml)?.[1] ?? "definition";
        const url = URL.createObjectURL(new Blob([yaml], { type: "application/yaml" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `${name}.yaml`;
        link.click();
        URL.revokeObjectURL(url);
    };

    const copyLabel = copied === "ok" ? "Copied" : copied === "failed" ? "Couldn't copy to the clipboard" : "Copy YAML";
    return (
        <div className="flex items-center gap-1.5">
            <button
                type="button"
                onClick={copy}
                aria-label={copyLabel}
                title={copyLabel}
                className={`${ICON_BUTTON} ${copied === "ok" ? "text-success-fg" : copied === "failed" ? "text-danger-fg" : "text-fg-muted hover:text-accent-fg"}`}
            >
                {copied === "ok" ? <CheckIcon className="w-4 h-4" /> : copied === "failed" ? <XIcon className="w-4 h-4" /> : <CopyIcon className="w-4 h-4" />}
            </button>
            <button
                type="button"
                onClick={download}
                disabled={!yaml.trim()}
                aria-label="Download as a .yaml file"
                title="Download as a .yaml file"
                className={`${ICON_BUTTON} text-fg-muted hover:text-accent-fg disabled:opacity-50 disabled:cursor-not-allowed`}
            >
                <DownloadIcon className="w-4 h-4" />
            </button>
        </div>
    );
}
