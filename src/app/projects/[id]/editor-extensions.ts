/** The editor settings as CodeMirror extensions. Apart from the menu, which loads without the editor. */
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";

import type { EditorSettings } from "./editor-settings";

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
