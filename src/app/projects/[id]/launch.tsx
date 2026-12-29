"use client";

import { useCallback, useEffect, useState } from "react";

import { T, useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { PREFILL } from "@/lib/files/signals";
import { CHECKS, launchTask, type SiteCheck } from "@/lib/launch/checks";
import { problem } from "@/lib/ui/problem";

type State = { address: string | null; site?: SiteCheck; failed?: boolean };

/** Search and sharing previews, icons, a privacy page draft and a checklist before launch. */
export function Launch({ projectId, chat }: { projectId: string; chat: boolean }) {
  const tr = useT();
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/projects/${projectId}/launch`).catch(() => null);
    if (response?.ok) setState(await response.json());
    else setError(await problem(response, tr("Request failed")));
    setBusy(false);
  }, [projectId, tr]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    void load();
  }, [load]);

  const site = state?.site;
  const missing = CHECKS.filter((c) => !site?.checks[c.id]).map((c) => c.id);

  async function ask() {
    const task = launchTask(missing);
    if (chat) return void window.dispatchEvent(new CustomEvent(PREFILL, { detail: task }));
    await navigator.clipboard.writeText(task);
    setCopied(true);
  }

  return (
    <section className="space-y-3 rounded-lg border p-4 text-sm">
      <h2 className="text-base font-semibold"><T k="Launch kit" /></h2>
      {busy && <p role="status"><T k="Checking the live page…" /></p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {state && !state.address && <p><T k="No live address yet. Add it under Apps or Domain to have the page checked." /></p>}
      {state?.failed && <p className="text-destructive"><T k="Could not read {address}." v={{ address: state.address ?? "" }} /></p>}
      {site && (
        <div className="overflow-hidden rounded-lg border" aria-label={tr("Sharing preview")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the app's own picture, from its own address */}
          {site.image && <img src={site.image} alt="" referrerPolicy="no-referrer" className="aspect-[1200/630] w-full object-cover" />}
          <div className="space-y-1 p-3">
            <p className="text-muted-foreground truncate text-xs">{state!.address}</p>
            <p className="font-medium break-words">{site.title || tr("No title")}</p>
            <p className="text-muted-foreground break-words">{site.description || tr("No description")}</p>
          </div>
        </div>
      )}
      <ul className="space-y-1">
        {CHECKS.map((c) => (
          <li key={c.id} className="flex items-baseline gap-2">
            <span aria-hidden>{site ? (site.checks[c.id] ? "✓" : "✗") : "○"}</span>
            <span className={site && !site.checks[c.id] ? "font-medium" : undefined}>{tr(c.label)}</span>
            <span className="sr-only">{site ? (site.checks[c.id] ? tr("Done") : tr("Missing")) : tr("Not checked")}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {missing.length > 0 && (
          <Button type="button" size="sm" disabled={busy} onClick={() => void ask()}>
            {chat ? <T k="Add what is missing" /> : copied ? <T k="Copied" /> : <T k="Copy instructions" />}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load()}><T k="Check again" /></Button>
      </div>
    </section>
  );
}
