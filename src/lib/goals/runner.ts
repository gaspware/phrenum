/**
 * Takes each active goal one run at a time, in the goal's own task, until the agents say it is
 * reached, they need an answer, or its budget, deadline or step limit runs out.
 */
import { randomUUID } from "node:crypto";

import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { conversations, goals, goalSteps, projects, runEvents, runs } from "@/db/schema";
import { alertInBackground } from "@/lib/alerts";
import { mayRunFor } from "@/lib/auth/access";
import { ownBranch } from "@/lib/changes";
import { allowedLogins } from "@/lib/config";
import { github } from "@/lib/github";
import { githubApp } from "@/lib/github-app";
import { msg } from "@/lib/i18n";
import { RunActiveError, startRun, StoppedError, taskSlots, atCapacity, onIdle } from "@/lib/runs/engine";
import { every } from "@/lib/schedule/ticker";
import { commitAndOpen, hasChanges, type ScheduleDeps } from "@/lib/schedules/runner";
import { isStopped } from "@/lib/stop/state";
import { addWorkspace, checkoutOf, createConversation } from "@/lib/workspaces";
import { Sandboxes } from "@/sandbox";

import { spentBy, stopStep } from "./index";
import { verdictOf, type GoalStatus } from "./rules";

type Goal = typeof goals.$inferSelect;

const defaultDeps = (): ScheduleDeps => ({ db: getDb(), github, app: githubApp, sandbox: new Sandboxes() });

/** Only a goal still active changes: a pause or the emergency stop made meanwhile stands. */
async function settle({ db }: ScheduleDeps, goal: Goal, status: Exclude<GoalStatus, "active">, reason: string | null) {
  const changed = await db.update(goals).set({ status, reason })
    .where(and(eq(goals.id, goal.id), eq(goals.status, "active"))).returning();
  if (!changed.length) return;
  const alert = status === "done" ? "finished" : "failed";
  const [now] = await db.select().from(goals).where(eq(goals.id, goal.id));
  alertInBackground(db, { projectId: goal.projectId, conversationId: now.conversationId ?? undefined, alert });
}

/** What the goal has left, or why it cannot take another step. */
async function remaining({ db }: ScheduleDeps, goal: Goal, now: Date) {
  const steps = await db.$count(goalSteps, eq(goalSteps.goalId, goal.id));
  const spent = await spentBy(db, goal.id);
  const tokens = goal.maxTokens - spent.tokens;
  const usd = goal.maxUsd === null ? null : goal.maxUsd - spent.costUsd;
  const over = goal.deadline <= now ? msg("The deadline has passed.")
    : steps >= goal.maxSteps ? msg("All its steps are used.")
    // Less than this buys no useful step.
    : tokens < 5_000 ? msg("The token budget is used.")
    : usd !== null && usd <= 0.005 ? msg("The cost budget is used.") : null;
  return { over, step: steps + 1, tokens, usd };
}

function message(goal: Goal, step: number, tokens: number) {
  return [
    step === 1 ? "Work toward this goal:" : "Carry on toward this goal:",
    goal.objective,
    goal.note && `The user says:\n${goal.note}`,
    `This is step ${step} of at most ${goal.maxSteps}, with about ${tokens.toLocaleString("en-US")} tokens left ` +
      `and until ${goal.deadline.toISOString()}. Nobody is watching. Take the next useful piece of work, finish it ` +
      "and check it. Do not commit or push.",
    "End your answer with a short report of what you did and what is left, then one last line: " +
      "`GOAL: DONE` when the whole goal is reached and checked, `GOAL: CONTINUE` when there is more to do, or " +
      "`GOAL: BLOCKED: <your question>` when you cannot go on without the user.",
  ].filter(Boolean).join("\n\n");
}

/** The task of the goal, on its own branch. */
async function taskOf({ db }: ScheduleDeps, goal: Goal, project: typeof projects.$inferSelect) {
  if (goal.conversationId) {
    const [found] = await db.select().from(conversations).where(eq(conversations.id, goal.conversationId));
    if (found) return found;
  }
  const id = randomUUID();
  await addWorkspace(db, project.id, id, ownBranch(id), project.baseBranch);
  const created = await createConversation(db, project.id, { title: `Goal: ${goal.objective.split("\n")[0]}`.slice(0, 80) }, id);
  await db.update(goals).set({ conversationId: created.id }).where(eq(goals.id, goal.id));
  return created;
}

/** The orchestrator's last answer after `after`, the run's failure and whether files changed. */
async function outcome({ db }: ScheduleDeps, conversationId: string, after: number) {
  const rows = await db.select().from(runEvents)
    .where(and(eq(runEvents.conversationId, conversationId), gt(runEvents.id, after), inArray(runEvents.type, ["text", "notice", "changes"])))
    .orderBy(asc(runEvents.id));
  const events = rows.map((r) => ({ type: r.type, ...(r.payload as { text?: string; threadId?: string; failed?: boolean }) }));
  return {
    answer: events.findLast((e) => e.type === "text" && !e.threadId)?.text ?? "",
    failure: events.findLast((e) => e.type === "notice" && e.failed)?.text,
    // Also why a run paused itself, such as when an agent is stuck.
    notice: events.findLast((e) => e.type === "notice" && !e.threadId)?.text,
    changed: events.some((e) => e.type === "changes"),
  };
}

async function lastEvent({ db }: ScheduleDeps, conversationId: string) {
  const [row] = await db.select({ id: runEvents.id }).from(runEvents)
    .where(eq(runEvents.conversationId, conversationId)).orderBy(desc(runEvents.id)).limit(1);
  return row?.id ?? 0;
}

/** Starts the goal's next step. The caller has claimed it. Returns when the run ends, in `done`. */
async function step(deps: ScheduleDeps, goal: Goal, now: Date) {
  const { db, sandbox } = deps;
  const [project] = await db.select().from(projects).where(eq(projects.id, goal.projectId));
  if (await isStopped(db, project.userId)) return void (await settle(deps, goal, "paused", msg("Everything was stopped.")));
  if (!(await mayRunFor(db, project.userId, allowedLogins()))) {
    return void (await settle(deps, goal, "paused", msg("The project's user no longer has access.")));
  }
  const left = await remaining(deps, goal, now);
  if (left.over) return void (await settle(deps, goal, "ended", left.over));
  if (!(await taskSlots(db, project.userId))) return;
  const task = await taskOf(deps, goal, project);
  const workspace = task.workspaceId ?? project.id;
  const before = await lastEvent(deps, task.id);
  const started = await startRun(
    {
      db, sandbox, client: deps.client, cloneDeps: deps.cloneDeps, quiet: true,
      // Within the step, so that the branch is still held.
      after: async () => {
        const [current] = await db.select().from(goals).where(eq(goals.id, goal.id));
        // The permission may have been taken back, or the goal paused, while the agents worked.
        if (!current?.openPullRequest || current.status !== "active") return;
        if (verdictOf((await outcome(deps, task.id, before)).answer).state !== "done") return;
        const checkout = await checkoutOf(db, project, workspace);
        if (!(await hasChanges(deps, checkout))) return;
        await commitAndOpen(deps, checkout, {
          title: goal.objective.split("\n")[0].slice(0, 72), label: "goal", prompt: goal.objective,
          opened: (pullRequest) => db.update(goals).set({ pullRequest }).where(eq(goals.id, goal.id)),
        });
      },
    },
    {
      projectId: project.id, userId: project.userId, conversationId: task.id, message: message(goal, left.step, left.tokens),
      limits: { maxTokens: left.tokens, maxUsd: left.usd }, actor: "Goal",
    },
  );
  const [row] = await db.insert(goalSteps).values({ goalId: goal.id, runId: started.runId }).returning();
  await db.update(goals).set({ note: null }).where(eq(goals.id, goal.id));
  return { done: started.done.then(() => close(deps, goal.id, row.id, started.runId, task.id, before)) };
}

/** Records the step's report and decides whether there is a next one. */
async function close(deps: ScheduleDeps, goalId: string, stepId: string, runId: string, conversationId: string, before: number) {
  const { db } = deps;
  const [goal] = await db.select().from(goals).where(eq(goals.id, goalId));
  const [run] = await db.select().from(runs).where(eq(runs.id, runId));
  // Gone with its project.
  if (!goal || !run) return;
  try {
    const { answer, failure, notice, changed } = await outcome(deps, conversationId, before);
    const [earlier] = await db.select().from(goalSteps).where(eq(goalSteps.goalId, goalId))
      .orderBy(desc(goalSteps.createdAt)).offset(1).limit(1);
    await db.update(goalSteps).set({ report: (answer || failure || "").slice(-4_000), finishedAt: new Date() })
      .where(eq(goalSteps.id, stepId));
    const verdict = verdictOf(answer);
    if (run.status !== "done") {
      // A step can be refused before the last token is spent.
      const over = (await remaining(deps, goal, new Date())).over
        ?? (/the task (token|cost) budget/.test(failure ?? "") ? msg("The token or cost budget is used.") : null);
      return await settle(deps, goal, over ? "ended" : "paused", over ?? failure ?? notice ?? msg("Its step was stopped."));
    }
    if (verdict.state === "done") return await settle(deps, goal, "done", null);
    if (verdict.state === "blocked") return await settle(deps, goal, "paused", verdict.question || msg("Open the task to see what it needs."));
    // A model that forgets the last line and changes nothing would otherwise go round in circles.
    if (verdict.state === "unsaid" && !changed && earlier && verdictOf(earlier.report).state === "unsaid") {
      return await settle(deps, goal, "paused", msg("Two steps in a row made no progress."));
    }
  } finally {
    await db.update(goals).set({ busy: false }).where(eq(goals.id, goalId));
  }
}

/** One pass: stops steps past their deadline and starts the next step of every waiting goal. */
export async function advanceGoals(deps: ScheduleDeps, now = new Date()) {
  const { db } = deps;
  const active = await db.select().from(goals).where(eq(goals.status, "active")).orderBy(asc(goals.createdAt));
  const started: Promise<void>[] = [];
  for (const goal of active) {
    if (goal.busy) {
      if (goal.deadline <= now) await stopStep(db, goal);
      continue;
    }
    if (atCapacity()) continue;
    // Claimed, so that two callers cannot start the same step.
    const [claimed] = await db.update(goals).set({ busy: true })
      .where(and(eq(goals.id, goal.id), eq(goals.busy, false), eq(goals.status, "active"))).returning();
    if (!claimed) continue;
    let running: { done: Promise<void> } | undefined;
    try {
      running = await step(deps, claimed, now) ?? undefined;
    } catch (error) {
      // A busy sandbox or checkout: the next pass tries again.
      if (error instanceof StoppedError) await settle(deps, claimed, "paused", msg("Everything was stopped."));
      else if (!(error instanceof RunActiveError)) {
        await settle(deps, claimed, "paused", error instanceof Error ? error.message : String(error));
      }
    }
    if (!running) await db.update(goals).set({ busy: false }).where(eq(goals.id, goal.id));
    else {
      running.done.catch((e: Error) => console.error("A goal's step could not be closed:", e.message));
      started.push(running.done);
    }
  }
  return started;
}

export function kickGoals(deps = defaultDeps()) {
  void advanceGoals(deps).catch((e: Error) => console.error("Goals:", e.message));
}

export async function startGoals(deps = defaultDeps()) {
  // A step cut off by a restart is over; the goal goes on with its next one.
  await deps.db.update(goals).set({ busy: false }).where(eq(goals.busy, true));
  onIdle("goals", () => kickGoals(deps));
  every("goals", 30_000, () => advanceGoals(deps));
}
