import type { CSSProperties } from "react";
import { useMetricIcons } from "../../hooks/useMetricIcons";

interface HeroIconProps {
  // A Heroicons outline name, e.g. a custom metric's icon from its definition.
  name: string;
  // Size it here, e.g. "size-3.5"; it draws in the current text colour.
  className?: string;
  // Left out, the icon keeps Heroicons' own 1.5 stroke.
  strokeWidth?: number;
}

// One of the bundled Heroicons outline SVGs, drawn inline so it takes the
// current colour. Until the icons load it holds its space empty.
export function HeroIcon({ name, className = "size-4", strokeWidth }: HeroIconProps) {
  const icons = useMetricIcons();
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 [&>svg]:size-full [&>svg]:[stroke-width:var(--hero-stroke,1.5)] ${className}`}
      // The SVG sets its own stroke-width, which an inherited value wouldn't override.
      style={strokeWidth != null ? ({ "--hero-stroke": strokeWidth } as CSSProperties) : undefined}
      dangerouslySetInnerHTML={{ __html: icons?.[name] ?? "" }}
    />
  );
}
