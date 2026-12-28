"use client";

/** The project's threads: every task, and under a running one its agents, to follow, redirect or stop. */
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { msg } from "@/lib/i18n";
import { T, useT } from "@/lib/i18n/client";
import type { Task } from "@/lib/tasks";
import type { Member, Team } from "@/lib/team";
import { problem } from "@/lib/ui/problem";

const POLL_MS = 3_000;

const STATUS: Record<string, string> = {
  working: msg("working"), needs_you: msg("needs you"), done: msg("done"), failed: msg("failed"), stopped: msg("stopped"),
  waiting: msg("waiting for its turn"), idle: msg("idle"),
};

/** What wants attention comes first. */
const ORDER = ["needs_you", "working", "waiting", "failed", "idle"];

const color = (status: string) =>
  status === "failed" ? "text-destructive" : status === "needs_you" ? "text-primary" : "text-muted-foreground";

const json = (body: unknown): RequestInit => ({
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

type Props = { projectId: string; tasks: Task[]; onOpenTask: (id: string, thread?: string) => void };

export function TeamPanel({ projectId, tasks, onOpenTask }: Props) {
  const tr = useT();
  const [teams, setTeams] = useState<Team[]>([]);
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

  if (!tasks.length) return <p className="text-muted-foreground text-sm"><T k="No threads yet. Your tasks show up here." /></p>;
  const threads = tasks.map((task) => {
    const team = task.state === "running" ? teams.find((t) => t.conversationId === task.id) : undefined;
    const needsYou = team?.members.some((m) => m.status === "needs_you");
    const status = needsYou ? "needs_you" : task.state === "running" ? "working" : task.state;
    return { task, team, status };
  }).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));

  return (
    <ul className="space-y-1">
      {threads.map(({ task, team, status }) => (
        <li key={task.id} className="rounded-md border">
          <button type="button" className="hover:bg-muted flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm lg:min-h-8" onClick={() => onOpenTask(task.id)}>
            <span className="min-w-0 flex-1 truncate font-medium">{task.title}</span>
            {team && <span className="text-muted-foreground shrink-0 text-xs">${team.members.reduce((sum, m) => sum + m.costUsd, 0).toFixed(3)}</span>}
            <span className={`shrink-0 text-xs ${color(status)} ${status === "working" ? "animate-pulse" : ""}`}>{tr(STATUS[status])}</span>
          </button>
          {team?.members.map((member) => (
            <Agent
              key={member.threadId ?? "lead"} url={url} conversationId={team.conversationId} member={member}
              onOpen={() => onOpenTask(task.id, member.threadId ?? undefined)}
            />
          ))}
        </li>
      ))}
    </ul>
  );
}

function Agent({ url, conversationId, member, onOpen }: { url: string; conversationId: string; member: Member; onOpen: () => void }) {
  const tr = useT();
  const [text, setText] = useState("");
  const [redirecting, setRedirecting] = useState(false);
  const [state, setState] = useState<{ error?: string; sent?: boolean }>({});
  const lead = member.threadId === null;
  const working = member.status === "working";

  async function send(to: string, init: RequestInit) {
    const response = await fetch(to, init).catch(() => null);
    setState(response?.ok ? { sent: true } : { error: await problem(response, tr("Could not reach the agent")) });
    return Boolean(response?.ok);
  }

  return (
    <div className="border-t py-1 pr-2 pl-6 text-sm">
      <div className="flex items-center gap-2">
        <button type="button" className="hover:bg-muted min-h-11 min-w-0 flex-1 rounded-md px-1 text-left lg:min-h-8" onClick={onOpen}>
          <span className="flex items-baseline gap-2">
            <span className="shrink-0 font-medium capitalize">{member.name ?? <T k="Orchestrator" />}</span>
            <span className="min-w-0 flex-1 truncate">{member.title}</span>
            <span className={`shrink-0 text-xs ${color(member.status)}`}>{tr(STATUS[member.status] ?? member.status)}</span>
          </span>
          <span className="text-muted-foreground block truncate font-mono text-xs" title={member.activity}>{member.activity}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {member.model && <>{member.model} · </>}
            <T k="{tokens} tokens" v={{ tokens: member.tokens.toLocaleString() }} /> · ${member.costUsd.toFixed(3)}
          </span>
        </button>
        {working && (
          <Button type="button" size="sm" variant="ghost" aria-expanded={redirecting} onClick={() => setRedirecting(!redirecting)}>
            <T k="Redirect" />
          </Button>
        )}
      </div>
      {working && redirecting && (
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
