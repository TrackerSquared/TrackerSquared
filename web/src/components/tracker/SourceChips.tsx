import type { Source } from "../../types/tracker";
import { useSettings } from "../../context/SettingsContext";
import { DATA_SOURCES, SOURCE_LABELS } from "../../utils/sources";
import { formatTimestamp } from "../../utils/format";
import { CHIP_CLASS, NEUTRAL_CHIP_COLORS } from "../ui/chipStyles";

interface SourceChipsProps {
  sources: Source[];
  className?: string;
}

// One neutral chip per enabled source, or "No sources". Problems are shown by
// the separate warning icon, not by colouring these.
export function SourceChips({ sources, className = "" }: SourceChipsProps) {
  const { settings } = useSettings();

  if (sources.length === 0) {
    return (
      <span
        className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS} ${className}`}
        title="No data sources are enabled, so this tracker won't collect data"
      >
        No sources
      </span>
    );
  }

  const ordered = DATA_SOURCES.flatMap((name) => sources.filter((s) => s.source === name));
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {ordered.map((s) => (
        <span
          key={s.source}
          className={`${CHIP_CLASS} ${NEUTRAL_CHIP_COLORS}`}
          title={`${SOURCE_LABELS[s.source]}: ${
            s.last_sync ? `last data ${formatTimestamp(s.last_sync, settings.timeFormat)}` : "no data yet"
          }`}
        >
          {SOURCE_LABELS[s.source]}
        </span>
      ))}
    </span>
  );
}
