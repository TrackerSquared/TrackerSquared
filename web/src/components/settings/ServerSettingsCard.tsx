import type { ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { GeneralSettingKey } from "../../types/settings";
import { Button } from "../ui/Button";
import { SectionCard, SectionSkeleton } from "../ui/SectionCard";
import type { ServerSettingsDraft } from "./useServerSettingsDraft";

interface ServerSettingsCardProps<K extends GeneralSettingKey> {
    title: string;
    subtitle?: string;
    form: ServerSettingsDraft<K>;
    // The rows, rendered once the settings have loaded.
    children: ReactNode;
}

const FADE = {
    initial: { opacity: 0, scale: 0.95 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.95 },
    transition: { duration: 0.12 },
};

// A card of server settings that are saved together. Save appears in the
// header, left of "Reset to defaults" (always shown, greyed out at the
// defaults), only while there's something to save, so the card never changes
// size.
export function ServerSettingsCard<K extends GeneralSettingKey>({ title, subtitle, form, children }: ServerSettingsCardProps<K>) {
    return (
        <SectionCard
            title={title}
            subtitle={subtitle}
            actions={
                // Always as tall as a button, so the header doesn't grow when one appears.
                <div className="flex items-center gap-2 min-h-7.5">
                    <AnimatePresence initial={false}>
                        {form.dirty && (
                            <motion.span key="save" {...FADE}>
                                <Button variant="primary" size="sm" onClick={form.save} busy={form.saving}>
                                    Save
                                </Button>
                            </motion.span>
                        )}
                    </AnimatePresence>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={form.resetToDefaults}
                        disabled={!form.canReset || form.saving}
                        title={!form.defaults ? "Couldn't load the defaults" : form.canReset ? undefined : "Already using the defaults"}
                    >
                        Reset to defaults
                    </Button>
                </div>
            }
        >
            {form.loadError && <p className="text-xs text-danger-fg">{form.loadError}</p>}
            {!form.values && !form.loadError && <SectionSkeleton />}
            {form.values && children}
        </SectionCard>
    );
}
