"use client";

/** Under the message box: what Phrenum will do with the message, and the way to change it. */
import type { Mode } from "@/lib/commands";
import { msg } from "@/lib/i18n";
import { T, useT } from "@/lib/i18n/client";
import { SHORTCUTS } from "@/lib/ui/shortcuts";

const NAMES: Record<Mode, string> = {
  implement: msg("Build"), plan: msg("Plan"), ask: msg("Ask"), debug: msg("Debug"),
  suggest: msg("Suggest"), playtest: msg("Playtest"),
};
/** Suggest and playtest are only listed once their command is typed. */
const OFFERED: Mode[] = ["implement", "plan", "ask", "debug"];

export function StartMode({ mode, picked, auto, onChoose, onIdea }: {
  mode: Mode;
  /** What Phrenum picks for this message. */
  picked: Mode;
  auto: boolean;
  onChoose: (mode: Mode | "") => void;
  /** Set when the message describes a new app. */
  onIdea?: () => void;
}) {
  const tr = useT();
  const modes = OFFERED.includes(mode) ? OFFERED : [...OFFERED, mode];
  return (
    <span className="mr-auto flex min-w-0 flex-wrap items-center gap-x-2">
      <select
        aria-label={tr("How Phrenum handles this message")} value={auto ? "" : mode}
        title={tr("/plan: {label}", { label: SHORTCUTS.planMode.label })}
        onChange={(e) => onChoose(e.target.value as Mode | "")}
        className="bg-background border-input h-8 rounded-md border px-2 text-xs"
      >
        <option value="">{tr("Auto: {mode}", { mode: tr(NAMES[picked]) })}</option>
        {modes.map((value) => <option key={value} value={value}>{tr(NAMES[value])}</option>)}
      </select>
      {onIdea && (
        <button type="button" onClick={onIdea} className="text-primary text-xs underline">
          <T k="Start with questions and mockups" />
        </button>
      )}
      {mode !== "implement" && <span className="text-muted-foreground text-xs"><T k="Nothing gets changed" /></span>}
    </span>
  );
}
