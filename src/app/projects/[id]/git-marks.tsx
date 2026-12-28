"use client";

import { browserT } from "@/lib/i18n";
import { msg } from "@/lib/i18n";
import { Chunk, unifiedMergeView } from "@codemirror/merge";
import { RangeSet, StateField, Text, type Extension } from "@codemirror/state";
import { gutter, GutterMarker } from "@codemirror/view";

const SINCE = { added: msg("Added since the last commit"), modified: msg("Modified since the last commit"), deleted: msg("Deleted since the last commit") };

class Bar extends GutterMarker {
  constructor(readonly kind: "added" | "modified" | "deleted") {
    super();
  }
  eq(other: Bar) {
    return other.kind === this.kind;
  }
  toDOM() {
    const bar = document.createElement("div");
    bar.className = `cm-git cm-git-${this.kind}`;
    bar.title = browserT(SINCE[this.kind]);
    return bar;
  }
}
const BARS = { added: new Bar("added"), modified: new Bar("modified"), deleted: new Bar("deleted") };

/** A gutter that marks the lines that differ from `original`. */
function changedLines(original: Text): Extension {
  const marks = (chunks: readonly Chunk[], doc: Text) => {
    const found = [];
    for (const chunk of chunks) {
      if (chunk.fromB === chunk.toB) {
        found.push(BARS.deleted.range(doc.lineAt(Math.min(chunk.fromB, doc.length)).from));
        continue;
      }
      const kind = chunk.fromA === chunk.toA ? BARS.added : BARS.modified;
      const last = doc.lineAt(Math.min(chunk.endB, doc.length)).number;
      for (let n = doc.lineAt(chunk.fromB).number; n <= last; n++) found.push(kind.range(doc.line(n).from));
    }
    return RangeSet.of(found);
  };
  const field = StateField.define({
    create(state) {
      const chunks = Chunk.build(original, state.doc);
      return { chunks, marks: marks(chunks, state.doc) };
    },
    update(value, transaction) {
      if (!transaction.docChanged) return value;
      const doc = transaction.state.doc;
      const chunks = Chunk.updateB(value.chunks, original, doc, transaction.changes);
      return { chunks, marks: marks(chunks, doc) };
    },
  });
  return [field, gutter({ class: "cm-git-gutter", markers: (view) => view.state.field(field).marks })];
}

/** Each change in the diff can be undone by itself; there is nothing to accept. */
function undoButton(type: "accept" | "reject", action: (event: MouseEvent) => void) {
  const button = document.createElement("button");
  if (type === "accept") {
    button.hidden = true;
    return button;
  }
  button.type = "button";
  button.name = "reject";
  button.textContent = browserT(msg("Undo change"));
  button.onmousedown = action;
  // For the keyboard.
  button.onclick = (event) => event.detail === 0 && action(event);
  return button;
}

/** The gutter markers, or the whole diff with removed lines shown in place. */
export function gitExtension(committed: string, diff: boolean): Extension {
  const original = Text.of(committed.split(/\r\n|\r|\n/));
  return diff
    ? unifiedMergeView({ original, mergeControls: undoButton, collapseUnchanged: { margin: 3, minSize: 4 } })
    : changedLines(original);
}
