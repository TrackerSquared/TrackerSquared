import { createContext, useContext, type ReactNode } from "react";
import { XIcon } from "../../ui/icons";
import { toGjsonPath } from "../../../lib/gjsonPath";

// Where a value sits in the document: object keys and array indexes.
export type JsonPath = (string | number)[];

// Lets values be picked to fill a field. Without it the tree is read-only.
export interface JsonTreeMapping {
    // What already reads each gjson path, e.g. "response.id" → Export userId,
    // each with a way to stop it reading that path.
    readBy: Map<string, { label: string; unlink: () => void }[]>;
    // The control a value opens to choose what it fills, given its gjson path.
    renderPicker: (path: string, value: unknown) => ReactNode;
}

const MappingContext = createContext<JsonTreeMapping | null>(null);

interface JsonTreeProps {
    value: unknown;
    mapping?: JsonTreeMapping;
}

// A tracker's JSON response as an indented tree, all of it shown, as the server
// received it. Keys are shown as they are, so dots and spaces stay visible.
// With mapping, values already read are marked and each one can be picked.
export function JsonTree({ value, mapping }: JsonTreeProps) {
    return (
        <MappingContext.Provider value={mapping ?? null}>
            <div className="font-mono text-xs leading-5">
                <JsonNode name={null} value={value} path={[]} />
            </div>
        </MappingContext.Provider>
    );
}

interface JsonNodeProps {
    // The key or index this value is under, or null for the top.
    name: string | number | null;
    value: unknown;
    path: JsonPath;
}

function JsonNode({ name, value, path }: JsonNodeProps) {
    const mapping = useContext(MappingContext);
    const isArray = Array.isArray(value);
    const isObject = value !== null && typeof value === "object";

    const label = name === null ? null : <KeyLabel name={name} />;
    if (!isObject) {
        const gjsonPath = toGjsonPath(path);
        const readAs = mapping?.readBy.get(gjsonPath) ?? [];
        return (
            <div className={`group/leaf flex flex-wrap items-center gap-x-1.5 px-1 min-w-0 rounded hover:bg-muted ${readAs.length > 0 ? "bg-accent-soft" : ""}`}>
                {label}
                <Leaf value={value} />
                {readAs.map(({ label: readLabel, unlink }) => (
                    <span key={readLabel} className="inline-flex items-center gap-0.5 font-sans text-3xs font-bold pl-1.5 pr-0.5 rounded bg-accent text-on-solid">
                        {readLabel}
                        <button
                            type="button"
                            onClick={unlink}
                            aria-label={`Stop ${readLabel} reading this value`}
                            title={`Stop ${readLabel} reading this value`}
                            className="px-0.5 rounded hover:bg-on-solid/20 cursor-pointer"
                        >
                            <XIcon className="w-3 h-3" />
                        </button>
                    </span>
                ))}
                {mapping && path.length > 0 && mapping.renderPicker(gjsonPath, value)}
            </div>
        );
    }

    const entries: [string | number, unknown][] = isArray
        ? (value as unknown[]).map((v, i) => [i, v])
        : Object.entries(value as Record<string, unknown>);
    const empty = isArray ? "[]" : "{}";

    return (
        <div className="min-w-0">
            {(label || entries.length === 0) && (
                <div className="flex items-center gap-1.5">
                    {label}
                    {entries.length === 0 && <span className="text-fg-subtle">{empty}</span>}
                </div>
            )}
            {entries.length > 0 && (
                <div className={label ? "ml-1 pl-3 border-l border-line" : ""}>
                    {entries.map(([key, child]) => (
                        <JsonNode key={key} name={key} value={child} path={[...path, key]} />
                    ))}
                </div>
            )}
        </div>
    );
}

function KeyLabel({ name }: { name: string | number }) {
    return <span className={`shrink-0 ${typeof name === "number" ? "text-fg-subtle" : "text-fg-secondary"}`}>{name}:</span>;
}

function Leaf({ value }: { value: unknown }) {
    if (value === null) return <span className="italic text-fg-subtle">null</span>;
    if (typeof value === "string") return <span className="text-success-fg break-all">"{value}"</span>;
    if (typeof value === "number") return <span className="text-accent-fg">{String(value)}</span>;
    if (typeof value === "boolean") return <span className="text-warning-fg">{String(value)}</span>;
    return <span className="text-fg">{String(value)}</span>;
}
