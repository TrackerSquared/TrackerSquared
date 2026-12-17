import { Fragment, useMemo } from "react";
import { highlightYaml, type YamlTokenKind } from "../../../lib/yamlHighlight";

// No italics or weights: the coloured copy sits exactly under the editor's
// own (transparent) text, so every character has to stay the same width.
const COLOURS: Record<YamlTokenKind, string> = {
    key: "text-accent-fg",
    string: "text-success-fg",
    number: "text-warning-fg",
    literal: "text-warning-fg",
    template: "text-stale-fg",
    comment: "text-fg-subtle",
    punct: "text-fg-muted",
    plain: "text-fg",
};

// The YAML editor's text, coloured. A trailing space keeps a final empty line
// tall enough to hold the cursor.
export function YamlHighlight({ text }: { text: string }) {
    const lines = useMemo(() => highlightYaml(text), [text]);
    return (
        <>
            {lines.map((tokens, i) => (
                <Fragment key={i}>
                    {i > 0 && "\n"}
                    {tokens.map((token, j) => (
                        <span key={j} className={COLOURS[token.kind]}>
                            {token.text}
                        </span>
                    ))}
                </Fragment>
            ))}
            {" "}
        </>
    );
}
