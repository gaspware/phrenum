/** AI suggestions shown as grey text after the cursor; Tab takes one. */
import { Prec, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type ViewUpdate } from "@codemirror/view";

const WAIT_MS = 700;
const BEFORE = 6000;
const AFTER = 2000;

type Ghost = { at: number; text: string } | null;
const suggest = StateEffect.define<Ghost>();

class GhostText extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: GhostText) {
    return other.text === this.text;
  }
  toDOM() {
    const span = document.createElement("span");
    span.textContent = this.text;
    span.style.cssText = "opacity:0.45;white-space:pre-wrap";
    return span;
  }
}

const ghost = StateField.define<Ghost>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(suggest)) return effect.value;
    return tr.docChanged || tr.selection ? null : value;
  },
  provide: (field) => EditorView.decorations.from(field, (value) =>
    value ? Decoration.set([Decoration.widget({ widget: new GhostText(value.text), side: 1 }).range(value.at)]) : Decoration.none),
});

export type Ask = (before: string, after: string, signal: AbortSignal) => Promise<string>;

export function suggestions(ask: Ask): Extension {
  const requests = ViewPlugin.fromClass(class {
    timer?: ReturnType<typeof setTimeout>;
    abort?: AbortController;
    constructor(readonly view: EditorView) {}
    cancel() {
      clearTimeout(this.timer);
      this.abort?.abort();
    }
    update(update: ViewUpdate) {
      if (!update.docChanged && !update.selectionSet) return;
      this.cancel();
      if (!update.transactions.some((t) => t.isUserEvent("input.type") || t.isUserEvent("delete"))) return;
      this.timer = setTimeout(() => void this.fetch(), WAIT_MS);
    }
    async fetch() {
      const { state } = this.view;
      const { head, empty } = state.selection.main;
      // Only where nothing but closing marks follow on the line.
      if (!empty || !/^[\s)\]}>"'`;,]*$/.test(state.sliceDoc(head, state.doc.lineAt(head).to))) return;
      const abort = (this.abort = new AbortController());
      const text = await ask(
        state.sliceDoc(Math.max(0, head - BEFORE), head), state.sliceDoc(head, head + AFTER), abort.signal,
      ).catch(() => "");
      if (abort.signal.aborted || !text || this.view.state.doc !== state.doc) return;
      this.view.dispatch({ effects: suggest.of({ at: head, text: text.replace(/\r\n?/g, "\n") }) });
    }
    destroy() {
      this.cancel();
    }
  });
  return [
    ghost,
    requests,
    Prec.highest(keymap.of([
      {
        key: "Tab",
        run(view) {
          const value = view.state.field(ghost);
          if (!value) return false;
          view.dispatch({
            changes: { from: value.at, insert: value.text },
            selection: { anchor: value.at + value.text.length },
            userEvent: "input.complete",
          });
          return true;
        },
      },
      {
        key: "Escape",
        run(view) {
          if (!view.state.field(ghost)) return false;
          view.dispatch({ effects: suggest.of(null) });
          return true;
        },
      },
    ])),
  ];
}
