"use client";

import Link from "next/link";
import { useState } from "react";

import { Card, field } from "@/components/page";
import { Button } from "@/components/ui/button";
import { ACTIONS, actionsFor, MAX_INSTRUCTIONS, MAX_PER_DAY, TRIGGERS, type Action, type Trigger } from "@/lib/automations/rules";
import { T, useT } from "@/lib/i18n/client";
import { problem } from "@/lib/ui/problem";

type State = {
  automations: { id: string; trigger: Trigger; action: Action; instructions: string; perDay: number; enabled: boolean }[];
  recent: { id: string; title: string; problem: string | null; conversationId: string | null }[];
};

export function Automations({ projectId, initial }: { projectId: string; initial: State }) {
  const tr = useT();
  const [state, setState] = useState(initial);
  const [trigger, setTrigger] = useState<Trigger>("report.error");
  const [action, setAction] = useState<Action>("plan");
  const [instructions, setInstructions] = useState("");
  const [perDay, setPerDay] = useState(3);
  const [message, setMessage] = useState("");
  const actions = actionsFor(trigger);
  const chosen = actions.includes(action) ? action : "plan";

  async function send(method: string, body: object) {
    setMessage("");
    const response = await fetch(`/api/projects/${projectId}/automations`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    if (!response?.ok) return setMessage(await problem(response, tr("Could not save")));
    setState(await response.json());
    if (method === "POST") setInstructions("");
  }

  return (
    <Card id="automations" className="scroll-mt-4 space-y-3 text-sm">
      <h2 className="text-base font-semibold"><T k="Automations" /></h2>
      <p className="text-muted-foreground">
        <T k="When something happens, Phrenum starts work on it by itself, within your budgets. It never pushes, and the emergency stop holds it." />
      </p>
      {state.automations.length > 0 && (
        <ul className="space-y-2">
          {state.automations.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 grow wrap-anywhere">
                {tr(TRIGGERS[a.trigger])} → {tr(ACTIONS[a.action])} · <T k="up to {n} a day" v={{ n: a.perDay }} />
              </span>
              <Button size="sm" variant="outline" onClick={() => send("PATCH", { id: a.id, enabled: !a.enabled })}>
                {a.enabled ? <T k="Pause" /> : <T k="Turn on" />}
              </Button>
              <Button size="sm" variant="outline" onClick={() => send("DELETE", { id: a.id })}><T k="Remove" /></Button>
            </li>
          ))}
        </ul>
      )}
      <label className="block">
        <T k="When" />
        <select className={field} value={trigger} onChange={(e) => setTrigger(e.target.value as Trigger)}>
          {Object.entries(TRIGGERS).map(([id, label]) => <option key={id} value={id}>{tr(label)}</option>)}
        </select>
      </label>
      <label className="block">
        <T k="Then" />
        <select className={field} value={chosen} onChange={(e) => setAction(e.target.value as Action)}>
          {actions.map((id) => <option key={id} value={id}>{tr(ACTIONS[id])}</option>)}
        </select>
      </label>
      <label className="block">
        {chosen === "task" ? <T k="Instructions" /> : <T k="Instructions (optional)" />}
        <textarea className={field} rows={3} maxLength={MAX_INSTRUCTIONS} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </label>
      <label className="block">
        <T k="At most this many times a day" />
        <input type="number" className={field} min={1} max={MAX_PER_DAY} value={perDay} onChange={(e) => setPerDay(Number(e.target.value))} />
      </label>
      <Button onClick={() => send("POST", { trigger, action: chosen, instructions, perDay })}><T k="Add automation" /></Button>
      {message && <p role="alert" className="text-destructive">{tr(message)}</p>}
      {state.recent.length > 0 && (
        <details>
          <summary className="cursor-pointer"><T k="Recent" /></summary>
          <ul className="mt-2 space-y-1">
            {state.recent.map((f) => (
              <li key={f.id} className="wrap-anywhere">
                {f.conversationId
                  ? <Link className="underline" href={`/projects/${projectId}?conversation=${f.conversationId}`}>{f.title}</Link>
                  : f.title}
                {f.problem && <span className="text-destructive"> · {tr(f.problem)}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
