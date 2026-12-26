"use client";

/** Live view of the agents at work in this project, to follow, redirect or stop them. */
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { msg } from "@/lib/i18n";
import { T, useT } from "@/lib/i18n/client";
import type { Member, Team } from "@/lib/team";
import { problem } from "@/lib/ui/problem";

const POLL_MS = 3_000;

const STATUS: Record<string, string> = { needs_you: msg("needs you"), done: msg("done"), failed: msg("failed"), stopped: msg("stopped") };

const json = (body: unknown): RequestInit => ({
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

export function TeamPanel({ projectId, onOpenTask }: { projectId: string; onOpenTask: (id: string) => void }) {
  const [teams, setTeams] = useState<Team[]>();
  const url = `/api/projects/${projectId}`;
  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      const response = await fetch(`${url}/team`).catch(() => null);
      const found = response?.ok ? ((await response.json()) as Team[]) : undefined;
      if (gone) return;
      if (found) setTeams(found);
      timer = setTimeout(load, POLL_MS);
    };
    void load();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [url]);

  if (!teams) return <p className="text-muted-foreground text-sm"><T k="Loading…" /></p>;
  if (!teams.length) {
    return <p className="text-muted-foreground text-sm"><T k="No agents are working. When a task runs, they show up here." /></p>;
  }
  return (
    <div className="space-y-4">
      {teams.map((team) => (
        <section key={team.conversationId} className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium underline-offset-2 hover:underline" onClick={() => onOpenTask(team.conversationId)}>
              {team.title}
            </button>
            <span className="text-muted-foreground text-xs">
              ${team.members.reduce((sum, m) => sum + m.costUsd, 0).toFixed(3)}
            </span>
          </div>
          {team.members.map((member) => (
            <Agent key={member.threadId ?? "lead"} url={url} conversationId={team.conversationId} member={member} />
          ))}
        </section>
      ))}
    </div>
  );
}

function Agent({ url, conversationId, member }: { url: string; conversationId: string; member: Member }) {
  const tr = useT();
  const [text, setText] = useState("");
  const [state, setState] = useState<{ error?: string; sent?: boolean }>({});
  const lead = member.threadId === null;
  const working = member.status === "working";

  async function send(to: string, init: RequestInit) {
    const response = await fetch(to, init).catch(() => null);
    setState(response?.ok ? { sent: true } : { error: await problem(response, tr("Could not reach the agent")) });
    return Boolean(response?.ok);
  }

  return (
    <div className="border-t pt-2 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-medium">{member.name ?? <T k="Orchestrator" />}</span>
        {member.title && <span className="min-w-0 truncate">{member.title}</span>}
        <span className="text-muted-foreground ml-auto text-xs">
          {!working && <>{tr(STATUS[member.status] ?? member.status)} · </>}
          {member.model && <>{member.model} · </>}
          <T k="{tokens} tokens" v={{ tokens: member.tokens.toLocaleString() }} /> · ${member.costUsd.toFixed(3)}
        </span>
      </div>
      <p className="text-muted-foreground truncate font-mono text-xs" title={member.activity}>{member.activity}</p>
      {working && (
        <form
          className="mt-1 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const message = text.trim();
            if (!message) return;
            const sent = lead
              ? await send(`${url}/queue`, json({ message, conversationId, kind: "steer" }))
              : await send(`${url}/threads/${member.threadId}`, json({ message, conversationId }));
            if (sent) setText("");
          }}
        >
          <input
            value={text} onChange={(e) => setText(e.target.value)} aria-label={tr("Redirect this agent")}
            placeholder={tr("Redirect this agent")} className="bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-sm"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!text.trim()}><T k="Send" /></Button>
          <Button
            type="button" size="sm" variant="ghost"
            title={lead ? tr("Stops the whole task") : tr("Stops this agent")}
            onClick={() => void (lead
              ? send(`${url}/stop?conversation=${conversationId}`, { method: "POST" })
              : send(`${url}/threads/${member.threadId}`, json({ stop: true, conversationId })))}
          >
            <T k="Stop" />
          </Button>
        </form>
      )}
      {state.sent && <p role="status" className="text-muted-foreground text-xs"><T k="Sent" /></p>}
      {state.error && <p role="alert" className="text-destructive text-xs">{tr(state.error)}</p>}
    </div>
  );
}
