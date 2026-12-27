"use client";

import { useState } from "react";

import { T, useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { msg } from "@/lib/i18n";

/** Ready-made choices for the project form. They only fill in fields: Save still applies them. */
const PRESETS = [
  {
    name: msg("Save money"), about: msg("Cheaper models for simple tasks, shorter runs, and nothing pushed on its own."),
    ticked: { autoModels: true, autoRepair: false, autopilot: false, fasterStarts: false },
    limits: { runTokens: 100_000, maxSteps: 25, maxSubagentCalls: 6 },
  },
  {
    name: msg("Balanced"), about: msg("The limits a new project starts with."),
    ticked: { autoModels: false, autoRepair: false, autopilot: false, fasterStarts: false },
    limits: { runTokens: 200_000, maxSteps: 40, maxSubagentCalls: 12 },
  },
  {
    name: msg("Hands-off"), about: msg("Longer runs, faster starts, and Phrenum repairs CI and answers review comments by pushing."),
    ticked: { autoModels: false, autoRepair: true, autopilot: true, fasterStarts: true },
    limits: { runTokens: 400_000, maxSteps: 80, maxSubagentCalls: 20 },
  },
];

export function Presets() {
  const tr = useT();
  const [chosen, setChosen] = useState<(typeof PRESETS)[number]>();

  function apply(form: HTMLFormElement, preset: (typeof PRESETS)[number]) {
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement | null;
    for (const [name, on] of Object.entries(preset.ticked)) {
      const box = input(name);
      // A click, so that the form sees the change.
      if (box && box.checked !== on) box.click();
    }
    const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    for (const [name, value] of Object.entries(preset.limits)) {
      const box = input(name);
      if (!box) continue;
      write.call(box, String(value));
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
    setChosen(preset);
  }

  return (
    <fieldset className="text-sm">
      <legend className="font-medium"><T k="Start from a preset" /></legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.name} type="button" size="sm" variant={chosen === preset ? "secondary" : "outline"}
            onClick={(e) => apply(e.currentTarget.form!, preset)}
          >
            {tr(preset.name)}
          </Button>
        ))}
      </div>
      {chosen && <p role="status" className="text-muted-foreground mt-1">{tr(chosen.about)} <T k="Press Save to apply." /></p>}
    </fieldset>
  );
}
