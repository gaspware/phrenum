"use client";

/** The translation files of the app being built: what is missing, and text not in them yet. */
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import type { Loose } from "@/lib/app-i18n/rules";
import { FILES_CHANGED } from "@/lib/files/signals";
import { T, useT } from "@/lib/i18n/client";
import { prefill } from "@/lib/ui/hand";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

type StringSet = { id: string; source: string; total: number; languages: { lang: string; missing: string[] }[] };

export function TranslatePanel({ projectId, scope, active, chat }: { projectId: string; scope: string; active: boolean; chat: boolean }) {
  const tr = useT();
  const url = scoped(`/api/projects/${projectId}/app-strings`, scope);
  const [sets, setSets] = useState<StringSet[]>();
  const [loose, setLoose] = useState<Loose[]>();
  const [added, setAdded] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const get = useCallback(async <T,>(address: string) => {
    const response = await fetch(address).catch(() => null);
    if (response?.ok) return (await response.json()) as T;
    setError(await problem(response, tr("Could not read the files")));
  }, [tr]);
  const read = useCallback(async () => {
    setError("");
    setSets((await get<StringSet[]>(url)) ?? []);
  }, [get, url]);

  useEffect(() => {
    if (active && !sets) void Promise.resolve().then(read);
  }, [active, sets, read]);

  async function translate(id: string, lang: string) {
    setError("");
    setNotice("");
    setBusy(`${id} ${lang}`);
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, lang }),
    }).catch(() => null);
    if (response?.ok) {
      const done = (await response.json()) as { path: string; added: number; left: number };
      setNotice(tr("{added} texts written to {path}. {left} are still missing.", done));
      window.dispatchEvent(new Event(FILES_CHANGED));
      await read();
    } else setError(await problem(response, tr("Could not do that")));
    setBusy("");
  }

  async function findLoose() {
    setError("");
    setBusy("loose");
    setLoose(await get<Loose[]>(`${url}${url.includes("?") ? "&" : "?"}loose=1`));
    setBusy("");
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold"><T k="The app's languages" /></h2>
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={Boolean(busy)} onClick={() => void read()}><T k="Refresh" /></Button>
      </div>
      {error && <p role="alert" className="text-destructive">{tr(error)}</p>}
      {notice && <p role="status">{notice}</p>}
      {!sets ? <p className="text-muted-foreground"><T k="Loading…" /></p> : !sets.length && (
        <div className="space-y-2">
          <p className="text-muted-foreground"><T k="No translation files found in this project." /></p>
          {chat && (
            <Button type="button" size="sm" onClick={() => prefill(tr("Set up translation in this app: move its texts into translation files, in the way that suits its framework."))}>
              <T k="Ask an agent to set it up" />
            </Button>
          )}
        </div>
      )}
      {sets?.map((set) => (
        <section key={set.id} className="bg-card space-y-2 rounded-lg border p-3">
          <h3 className="font-mono text-xs break-all">{set.id}</h3>
          <p className="text-muted-foreground"><T k="Texts: {total}. Written in {source}." v={{ total: set.total, source: set.source }} /></p>
          {set.languages.map(({ lang, missing }) => (
            <div key={lang} className="space-y-1">
              <div className="flex items-center gap-2">
                <b>{lang}</b>
                <span>{missing.length ? <T k="{count} missing" v={{ count: missing.length }} /> : <T k="Complete" />}</span>
                {missing.length > 0 && (
                  <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={Boolean(busy)} onClick={() => void translate(set.id, lang)}>
                    {busy === `${set.id} ${lang}` ? <T k="Translating…" /> : <T k="Translate" />}
                  </Button>
                )}
              </div>
              {missing.length > 0 && (
                <details>
                  <summary className="text-muted-foreground"><T k="Show what is missing" /></summary>
                  <ul className="max-h-40 overflow-auto font-mono text-xs">{missing.map((key) => <li key={key}>{key}</li>)}</ul>
                </details>
              )}
            </div>
          ))}
          <form className="flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void translate(set.id, added.trim()); }}>
            <input aria-label={tr("New language")} placeholder={tr("New language, such as de")} required value={added} onChange={(e) => setAdded(e.target.value)} className="bg-background border-input min-w-0 rounded-md border p-1.5" />
            <Button type="submit" size="sm" variant="outline" disabled={Boolean(busy)}><T k="Add language" /></Button>
          </form>
        </section>
      ))}
      <section className="space-y-2">
        <h2 className="font-semibold"><T k="Text written into pages" /></h2>
        <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void findLoose()}>
          {busy === "loose" ? <T k="Searching…" /> : <T k="Find text" />}
        </Button>
        {loose && (loose.length ? (
          <>
            <ul className="bg-card max-h-64 divide-y overflow-auto rounded-lg border text-xs">
              {loose.map((l, i) => <li key={i} className="px-2 py-1">{l.text} <span className="text-muted-foreground font-mono">{l.file}:{l.line}</span></li>)}
            </ul>
            {chat && (
              <Button type="button" size="sm" onClick={() => prefill(tr("Move the text written straight into these files into the translation files: {files}", { files: [...new Set(loose.map((l) => l.file))].slice(0, 30).join(", ") }))}>
                <T k="Ask an agent to move it" />
              </Button>
            )}
          </>
        ) : <p className="text-muted-foreground"><T k="Nothing found." /></p>)}
      </section>
    </div>
  );
}
