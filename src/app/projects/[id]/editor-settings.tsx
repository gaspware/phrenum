"use client";

import { indentUnit } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";

import { T, useT } from "@/lib/i18n/client";
import { useStored, writeStored } from "@/lib/ui/stored";

export type EditorSettings = { wrap?: boolean; size?: number; autosave?: boolean; complete?: boolean };

const KEY = "plenum:editor";
const NONE: EditorSettings = {};
const SIZES = [11, 12, 13, 14, 15, 16, 18, 20];

export const useEditorSettings = () => useStored<EditorSettings>(KEY, NONE);

/** Tabs or spaces, and how many, as the file already does it. */
export function indentOf(content: string) {
  if (/^\t/m.test(content)) return "\t";
  const widths = [...content.slice(0, 20_000).matchAll(/^( +)(?=[^\s*])/gm)].map((m) => m[1].length).filter((n) => n > 1);
  return " ".repeat(widths.length ? Math.min(8, ...widths) : 2);
}

/** Tab indents; Escape and then Tab leaves the editor. */
export const indentation = (content: string): Extension => {
  const unit = indentOf(content);
  return [keymap.of([indentWithTab]), indentUnit.of(unit), EditorState.tabSize.of(unit === "\t" ? 4 : unit.length)];
};

export const appearance = ({ wrap, size = 13 }: EditorSettings): Extension => [
  wrap ? EditorView.lineWrapping : [],
  EditorView.theme({ "&": { fontSize: `${size}px` } }),
];

export function SettingsMenu() {
  const tr = useT();
  const settings = useEditorSettings();
  const set = (change: EditorSettings) => writeStored(KEY, { ...settings, ...change });
  const check = (name: "wrap" | "autosave" | "complete", label: string) => (
    <label className="flex items-center gap-2 py-1">
      <input type="checkbox" checked={Boolean(settings[name])} onChange={(e) => set({ [name]: e.target.checked })} />
      {label}
    </label>
  );
  return (
    <details className="relative shrink-0">
      <summary className="cursor-pointer list-none px-2 py-1 text-xs" title={tr("Editor settings")} aria-label={tr("Editor settings")}>⚙</summary>
      <div className="bg-popover text-popover-foreground absolute right-0 z-30 w-64 rounded-md border p-3 text-sm shadow-lg">
        {check("wrap", tr("Wrap long lines"))}
        {check("autosave", tr("Save automatically"))}
        {check("complete", tr("AI suggestions as you type"))}
        <p className="text-muted-foreground pb-1 text-xs"><T k="Suggestions use your helper model and cost tokens. Tab accepts, Escape dismisses." /></p>
        <label className="flex items-center justify-between gap-2 py-1">
          <T k="Text size" />
          <select value={settings.size ?? 13} onChange={(e) => set({ size: Number(e.target.value) })} className="bg-background rounded-md border p-1">
            {SIZES.map((size) => <option key={size}>{size}</option>)}
          </select>
        </label>
      </div>
    </details>
  );
}
