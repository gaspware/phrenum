"use client";

import { useState } from "react";

import { Card, field } from "@/components/page";
import { Button } from "@/components/ui/button";
import { T, useT } from "@/lib/i18n/client";
import { FIELDS, TRACKERS, type TrackerKind } from "@/lib/trackers/rules";
import { problem } from "@/lib/ui/problem";

type Tracker = { id: string; kind: TrackerKind; source: string; comment: boolean; lastError: string | null };

export function Trackers({ projectId, initial }: { projectId: string; initial: Tracker[] }) {
  const tr = useT();
  const [list, setList] = useState(initial);
  const [kind, setKind] = useState<TrackerKind>("linear");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function send(method: string, body: object) {
    setMessage("");
    setBusy(true);
    const response = await fetch(`/api/projects/${projectId}/trackers`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      setMessage(await problem(response, tr("Could not save")));
      return false;
    }
    setList(await response.json());
    return true;
  }

  return (
    <Card id="trackers" className="scroll-mt-4 space-y-3 text-sm">
      <h2 className="text-base font-semibold"><T k="Issue trackers" /></h2>
      <p className="text-muted-foreground">
        <T k="Open issues from Linear, Jira or Trello appear on the task board, where you choose which to queue." />
      </p>
      {list.length > 0 && (
        <ul className="space-y-2">
          {list.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 grow wrap-anywhere">
                {TRACKERS[t.kind]} · {t.source}
                {t.lastError && <span className="text-destructive"> · {tr(t.lastError)}</span>}
              </span>
              <Button size="sm" variant="outline" onClick={() => send("DELETE", { id: t.id })}><T k="Remove" /></Button>
            </li>
          ))}
        </ul>
      )}
      <form
        key={kind} className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          if (await send("POST", { ...Object.fromEntries(data), kind, comment: data.has("comment") })) form.reset();
        }}
      >
        <label className="block">
          <T k="Tracker" />
          <select className={field} value={kind} onChange={(e) => setKind(e.target.value as TrackerKind)}>
            {Object.entries(TRACKERS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {FIELDS[kind].map((f) => (
          <label key={f.name} className="block">
            {tr(f.label)}
            <input name={f.name} type={f.secret ? "password" : "text"} autoComplete="off" required placeholder={f.hint} className={field} />
          </label>
        ))}
        <label className="flex items-center gap-2">
          <input type="checkbox" name="comment" />
          <T k="Comment on the issue when its task ends" />
        </label>
        <Button type="submit" disabled={busy}><T k="Add tracker" /></Button>
      </form>
      {message && <p role="alert" className="text-destructive">{tr(message)}</p>}
    </Card>
  );
}
