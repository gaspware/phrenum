"use client";

/** Goals the agents work toward on their own, within a budget and a deadline. */
import { useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import type { GoalView } from "@/lib/goals";
import { DEFAULT_GOAL_TOKENS, DEFAULT_STEPS, GOAL_STATUS_LABELS, MAX_OBJECTIVE, MAX_STEPS } from "@/lib/goals/rules";
import { T, useT } from "@/lib/i18n/client";
import { problem } from "@/lib/ui/problem";

import { MessageText } from "./message";

const POLL_MS = 5_000;
const field = "bg-background rounded-md border px-2 py-1 text-sm";

type Send = (method: string, body: unknown) => Promise<boolean>;

export function GoalsPanel({ projectId, onOpenTask }: { projectId: string; onOpenTask: (id: string) => void }) {
  const tr = useT();
  const [goals, setGoals] = useState<GoalView[]>();
  const [error, setError] = useState("");
  const url = `/api/projects/${projectId}/goals`;
  useEffect(() => {
    const load = () => fetch(url).then((r) => (r.ok ? (r.json() as Promise<GoalView[]>) : undefined))
      .then((found) => found && setGoals(found)).catch(() => undefined);
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [url]);

  const send: Send = async (method, body) => {
    setError("");
    const response = await fetch(url, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => null);
    if (response?.ok) setGoals((await response.json()) as GoalView[]);
    else setError(await problem(response, tr("Could not change the goal")));
    return Boolean(response?.ok);
  };

  return (
    <div className="space-y-4">
      <NewGoal send={send} />
      {error && <p role="alert" className="text-destructive text-sm">{tr(error)}</p>}
      {goals?.map((goal) => <Goal key={goal.id} goal={goal} send={send} onOpenTask={onOpenTask} />)}
    </div>
  );
}

/** Budget, deadline and step limit, shared by a new goal and one resumed. */
function Limits({ steps, tokens, usd, days }: { steps: number; tokens: number; usd: number | null; days: number }) {
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      <label className="flex items-center gap-1"><T k="Token budget" />
        <input name="maxTokens" type="number" min={10_000} step={10_000} defaultValue={tokens} required className={`${field} w-32`} />
      </label>
      <label className="flex items-center gap-1"><T k="Cost limit ($)" />
        <input name="maxUsd" type="number" min={0.01} step={0.01} defaultValue={usd ?? ""} className={`${field} w-24`} />
      </label>
      <label className="flex items-center gap-1"><T k="Days" />
        <input name="days" type="number" min={0.1} max={30} step={0.1} defaultValue={days} required className={`${field} w-20`} />
      </label>
      <label className="flex items-center gap-1"><T k="Steps" />
        <input name="maxSteps" type="number" min={1} max={MAX_STEPS} defaultValue={steps} required className={`${field} w-20`} />
      </label>
    </div>
  );
}

/** The form's fields, with the number of days turned into a deadline. */
function read(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  const { days, ...values } = Object.fromEntries(new FormData(event.currentTarget));
  return { ...values, deadline: new Date(Date.now() + Number(days) * 86_400_000).toISOString() };
}

function NewGoal({ send }: { send: Send }) {
  const tr = useT();
  return (
    <form
      className="space-y-2 rounded-lg border p-3"
      onSubmit={async (e) => {
        const form = e.currentTarget;
        const values = read(e) as Record<string, unknown>;
        if (await send("POST", { ...values, openPullRequest: values.openPullRequest === "on" })) form.reset();
      }}
    >
      <textarea
        name="objective" required maxLength={MAX_OBJECTIVE} rows={3} aria-label={tr("Goal")}
        placeholder={tr("What should be true when the agents are done?")} className={`${field} w-full`}
      />
      <Limits steps={DEFAULT_STEPS} tokens={DEFAULT_GOAL_TOKENS} usd={null} days={1} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="openPullRequest" />
        <T k="Push a branch and open a pull request when the goal is reached" />
      </label>
      <Button type="submit" size="sm"><T k="Start" /></Button>
    </form>
  );
}

function Goal({ goal, send, onOpenTask }: { goal: GoalView; send: Send; onOpenTask: (id: string) => void }) {
  const tr = useT();
  const last = goal.steps.at(-1);
  return (
    <section className="space-y-2 rounded-lg border p-3 text-sm">
      <p className="font-medium whitespace-pre-wrap">{goal.objective}</p>
      <p className="text-muted-foreground text-xs">
        {tr(GOAL_STATUS_LABELS[goal.status])} ·{" "}
        <T k="Step {done} of {max}" v={{ done: goal.steps.length, max: goal.maxSteps }} /> ·{" "}
        <T k="{tokens} of {max} tokens" v={{ tokens: goal.tokens.toLocaleString(), max: goal.maxTokens.toLocaleString() }} /> ·{" "}
        ${goal.costUsd.toFixed(3)}{goal.maxUsd !== null && ` / $${goal.maxUsd}`} ·{" "}
        <T k="Deadline {date}" v={{ date: new Date(goal.deadline).toLocaleString() }} />
      </p>
      {goal.reason && <p role="status">{tr(goal.reason)}</p>}
      {last?.report && <MessageText text={last.report} />}
      {goal.steps.length > 1 && (
        <details>
          <summary className="cursor-pointer"><T k="Earlier reports" /></summary>
          {goal.steps.slice(0, -1).reverse().map((step) => (
            <div key={step.id} className="border-t pt-2"><MessageText text={step.report} /></div>
          ))}
        </details>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {goal.conversationId && (
          <Button type="button" size="sm" variant="outline" onClick={() => onOpenTask(goal.conversationId!)}><T k="Open task" /></Button>
        )}
        {goal.pullRequest && <a href={goal.pullRequest} target="_blank" rel="noreferrer" className="underline"><T k="Pull request" /></a>}
        {goal.status === "active" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => void send("PATCH", { id: goal.id, pause: true })}><T k="Pause" /></Button>
        ) : !goal.busy && (
          <Button type="button" size="sm" variant="ghost" onClick={() => window.confirm(tr("Delete this goal?")) && void send("DELETE", { id: goal.id })}>
            <T k="Delete" />
          </Button>
        )}
      </div>
      {goal.status !== "active" && goal.status !== "done" && (
        <form className="space-y-2 border-t pt-2" onSubmit={(e) => void send("PATCH", { id: goal.id, resume: true, ...read(e) })}>
          <textarea name="note" rows={2} aria-label={tr("Answer or new direction")} placeholder={tr("Answer or new direction")} className={`${field} w-full`} />
          <Limits steps={goal.maxSteps} tokens={goal.maxTokens} usd={goal.maxUsd} days={1} />
          <Button type="submit" size="sm"><T k="Resume" /></Button>
        </form>
      )}
    </section>
  );
}
