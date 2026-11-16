// <Card>: the rounded box that pages are built from. It sets only the
// surface (background, border, radius, shadow); padding and layout come from
// className. Use SectionCard for a card with a title row.
import type { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLElement> {
    as?: "div" | "section" | "aside" | "nav";
}

export function Card({ as: Tag = "div", className = "", ...rest }: CardProps) {
    return (
        <Tag
            {...rest}
            className={`bg-surface rounded-2xl border border-line shadow-xs ${className}`}
        />
    );
}
