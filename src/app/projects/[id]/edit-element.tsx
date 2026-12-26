"use client";

/** Changes text, colours and spacing of a picked element, and writes them to the files. No model. */
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { FILES_CHANGED } from "@/lib/files/signals";
import { T, useT } from "@/lib/i18n/client";
import { msg } from "@/lib/i18n";
import {
  appendRule, changedStyles, cssRule, plainText, replaceAt, stylesheets, MAX_TEXT, type Editable, type Property, type Styles,
} from "@/lib/preview/edit";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

const FIELDS: { property: Property; label: string; kind: "color" | "number" }[] = [
  { property: "color", label: msg("Text colour"), kind: "color" },
  { property: "background-color", label: msg("Background"), kind: "color" },
  { property: "font-size", label: msg("Text size"), kind: "number" },
  { property: "padding", label: msg("Inner spacing"), kind: "number" },
  { property: "margin", label: msg("Outer spacing"), kind: "number" },
];
const input = "bg-background min-w-0 rounded-md border px-2 py-1 text-sm";

type Place = { path: string; version: string; line: number; column: number; preview: string };
type Props = {
  projectId: string; scope: string; element: Editable;
  onTry: (styles: Styles, text?: string) => void;
  onSaved: () => void;
  onAsk?: (request: string) => void;
};

export function EditElement({ projectId, scope, element, onTry, onSaved, onAsk }: Props) {
  const tr = useT();
  const [styles, setStyles] = useState<Styles>(element.styles);
  const [text, setText] = useState(element.text);
  /** Where the old words are, when there is more than one place. */
  const [places, setPlaces] = useState<Place[]>();
  const [sheets, setSheets] = useState<string[]>();
  const [sheet, setSheet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const api = (path: string) => scoped(`/api/projects/${projectId}/${path}`, scope);
  const changed = changedStyles(element.styles, styles);
  const styled = Object.keys(changed).length > 0;
  const reworded = Boolean(element.text) && text.trim() !== element.text && text.trim() !== "";

  function update(nextStyles: Styles, nextText: string) {
    setStyles(nextStyles);
    setText(nextText);
    setPlaces(undefined);
    setError("");
    onTry(changedStyles(element.styles, nextStyles), element.text ? nextText : undefined);
    if (!sheets && Object.keys(changedStyles(element.styles, nextStyles)).length) void findSheets();
  }

  async function findSheets() {
    setSheets([]);
    const response = await fetch(api("files")).catch(() => null);
    if (!response?.ok) return setError(await problem(response, tr("Could not list the files.")));
    const found = stylesheets(((await response.json()) as { paths: string[] }).paths);
    setSheets(found);
    setSheet(found[0] ?? "");
  }

  async function write(path: string, change: (content: string) => string | null) {
    const url = api(`file?path=${encodeURIComponent(path)}`);
    const response = await fetch(url).catch(() => null);
    if (!response?.ok) throw new Error(await problem(response, tr("Could not save")));
    const { content, version, notice } = (await response.json()) as { content?: string; version?: string; notice?: string };
    const next = content === undefined ? null : change(content);
    if (next === null) throw new Error(notice ?? tr("The file has changed. Pick the element again."));
    const saved = await fetch(api("file"), {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, content: next, version }),
    }).catch(() => null);
    if (!saved?.ok) throw new Error(await problem(saved, tr("Could not save")));
    window.dispatchEvent(new CustomEvent(FILES_CHANGED));
  }

  async function search(): Promise<Place[]> {
    const response = await fetch(api("search"), {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: element.text, matchCase: true, exclude: "*.css,*.scss,*.md,*.lock,*.test.*" }),
    }).catch(() => null);
    if (!response?.ok) throw new Error(await problem(response, tr("The search failed")));
    const { files } = (await response.json()) as {
      files: { path: string; version: string; matches: { line: number; column: number; preview: string }[] }[];
    };
    return files.flatMap(({ path, version, matches }) => matches.map((match) => ({ path, version, ...match })));
  }

  /** `place` is the one the user chose, when there were several. */
  async function save(place?: Place) {
    setBusy(true);
    setError("");
    try {
      let at = place;
      if (reworded && !at) {
        const found = await search();
        if (!found.length) throw new Error(tr("These words are not written out in the files, so only an agent can change them."));
        if (found.length > 1) {
          setPlaces(found.slice(0, 20));
          return;
        }
        at = found[0];
      }
      if (styled && !sheet) throw new Error(tr("No stylesheet was found, so only an agent can change the look."));
      // Text first: it can be refused, and then nothing has been written.
      if (at) {
        await write(at.path, (content) => {
          if (!plainText(text.trim())) throw new Error(tr("Leave out < > { } and backslashes."));
          return replaceAt(content, at.line, at.column, element.text, text.trim());
        });
      }
      if (styled) await write(sheet, (content) => appendRule(content, cssRule(element.selector, changed)));
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-card max-h-36 shrink-0 space-y-2 overflow-auto rounded-md border p-2 text-sm">
      {element.text && (
        <label className="block space-y-1">
          <span className="font-medium"><T k="Text" /></span>
          <input className={`${input} w-full`} maxLength={MAX_TEXT} value={text} onChange={(e) => update(styles, e.target.value)} />
        </label>
      )}
      <div className="flex flex-wrap gap-3">
        {FIELDS.map(({ property, label, kind }) => (
          <label key={property} className="flex items-center gap-1">
            <span>{tr(label)}</span>
            {kind === "color" ? (
              <input type="color" className="h-7 w-9" value={styles[property] || "#000000"}
                onChange={(e) => update({ ...styles, [property]: e.target.value }, text)} />
            ) : (
              <input type="number" className={`${input} w-20`} min={property === "margin" ? -999 : 0} max={999}
                value={styles[property] ? parseFloat(styles[property]) : ""}
                onChange={(e) => update({ ...styles, [property]: e.target.value === "" ? element.styles[property] : `${e.target.value}px` }, text)} />
            )}
          </label>
        ))}
      </div>
      {styled && (
        <div className="space-y-1">
          {sheets && sheets.length > 0 && (
            <label className="flex flex-wrap items-center gap-1">
              <span><T k="Save the look in" /></span>
              <select className={input} value={sheet} onChange={(e) => setSheet(e.target.value)}>
                {sheets.map((path) => <option key={path}>{path}</option>)}
              </select>
            </label>
          )}
          <p className="text-muted-foreground truncate font-mono text-xs" title={element.selector}>{element.selector}</p>
          {element.count > 1 && <p className="text-muted-foreground"><T k="This changes {count} elements on the page." v={{ count: element.count }} /></p>}
        </div>
      )}
      {places && (
        <div className="space-y-1">
          <p><T k="The words are in several places. Choose the one to change." /></p>
          <ul className="space-y-1">
            {places.map((place) => (
              <li key={`${place.path}:${place.line}:${place.column}`}>
                <button type="button" disabled={busy} className="hover:bg-muted w-full truncate rounded px-1 text-left font-mono text-xs" onClick={() => void save(place)}>
                  {place.path}:{place.line} {place.preview}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="text-destructive">{tr(error)}</p>}
      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" size="sm" disabled={busy || (!styled && !reworded) || (styled && !sheet)} onClick={() => void save()}>
          {busy ? <T k={"Saving…"} /> : <T k="Save to files" />}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => update(element.styles, element.text)}><T k="Reset" /></Button>
        {onAsk && error && (styled || reworded) && (
          <Button type="button" size="sm" variant="outline" onClick={() => onAsk([
            reworded && `Change its text to ${JSON.stringify(text.trim())}.`,
            styled && `Give it this style: ${Object.entries(changed).map(([k, v]) => `${k}: ${v}`).join("; ")}.`,
          ].filter(Boolean).join(" "))}><T k="Ask the agents instead" /></Button>
        )}
      </div>
    </div>
  );
}
