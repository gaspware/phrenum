/** A project's goals and what their steps reported. */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@/db";
import { goals, goalSteps, modelUsage, runs } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { redact } from "@/lib/agents/redact";
import { msg } from "@/lib/i18n";
import { stopRun } from "@/lib/runs/engine";
import { projectEnv } from "@/lib/variables";
import type { Project } from "@/lib/workspaces";

import { MAX_ACTIVE_GOALS, MAX_OBJECTIVE, type GoalLimits, type GoalStatus } from "./rules";

export class GoalError extends Error {}

const SHOWN = 20;

/** Tokens and dollars the goal's steps have used so far. */
export async function spentBy(db: Db, goalId: string) {
  const ids = db.select({ id: goalSteps.runId }).from(goalSteps).where(eq(goalSteps.goalId, goalId));
  const [row] = await db.select({
    tokens: sql<number>`coalesce(sum(${modelUsage.inputTokens} + ${modelUsage.outputTokens}), 0)`.mapWith(Number),
    costUsd: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)`.mapWith(Number),
  }).from(modelUsage).where(inArray(modelUsage.runId, ids));
  return row;
}

export type GoalView = {
  id: string; objective: string; status: GoalStatus; reason: string | null; busy: boolean;
  maxSteps: number; maxTokens: number; maxUsd: number | null; deadline: string;
  conversationId: string | null; pullRequest: string | null;
  tokens: number; costUsd: number;
  steps: { id: string; report: string; at: string }[];
};

export async function listGoals(db: Db, projectId: string): Promise<GoalView[]> {
  const rows = await db.select().from(goals).where(eq(goals.projectId, projectId))
    .orderBy(desc(goals.createdAt)).limit(SHOWN);
  return Promise.all(rows.map(async (g) => {
    const steps = await db.select().from(goalSteps).where(eq(goalSteps.goalId, g.id)).orderBy(asc(goalSteps.createdAt));
    return {
      id: g.id, objective: g.objective, status: g.status, reason: g.reason, busy: g.busy,
      maxSteps: g.maxSteps, maxTokens: g.maxTokens, maxUsd: g.maxUsd, deadline: g.deadline.toISOString(),
      conversationId: g.conversationId, pullRequest: g.pullRequest,
      ...(await spentBy(db, g.id)),
      steps: steps.map((s) => ({ id: s.id, report: s.report, at: s.createdAt.toISOString() })),
    };
  }));
}

const find = async (db: Db, projectId: string, id: string) => {
  const [row] = /^[0-9a-f-]{36}$/i.test(id)
    ? await db.select().from(goals).where(and(eq(goals.id, id), eq(goals.projectId, projectId)))
    : [];
  if (!row) throw new GoalError(msg("That goal no longer exists."));
  return row;
};

async function checkRoom(db: Db, projectId: string) {
  const active = await db.$count(goals, and(eq(goals.projectId, projectId), eq(goals.status, "active")));
  if (active >= MAX_ACTIVE_GOALS) throw new GoalError(msg(`A project can work on ${MAX_ACTIVE_GOALS} goals at once.`));
}

async function clean(db: Db, projectId: string, text: string) {
  const { scrub } = await projectEnv(db, projectId);
  return redact(scrub(text.trim()));
}

export async function createGoal(db: Db, project: Project, objective: string, limits: GoalLimits, openPullRequest: boolean) {
  if (project.kind === "terminal") throw new GoalError(msg("Lungful's agents do not run in a terminal project."));
  if (!objective.trim() || objective.length > MAX_OBJECTIVE) {
    throw new GoalError(msg(`Describe the goal, in up to ${MAX_OBJECTIVE} characters.`));
  }
  await checkRoom(db, project.id);
  const text = await clean(db, project.id, objective);
  const [row] = await db.insert(goals).values({ ...limits, projectId: project.id, objective: text, openPullRequest }).returning();
  const may = openPullRequest ? ", which may push a branch and open a pull request" : "";
  await recordAudit(db, project, "run", `Set a goal${may}: ${text.slice(0, 120)}`);
  return row.id;
}

export async function pauseGoal(db: Db, project: Project, id: string) {
  const goal = await find(db, project.id, id);
  await db.update(goals).set({ status: "paused", reason: null }).where(and(eq(goals.id, id), eq(goals.status, "active")));
  if (goal.busy) await stopStep(db, goal);
}

/** Stops the run of the goal's current step. */
export async function stopStep(db: Db, goal: typeof goals.$inferSelect) {
  const [step] = await db.select({ runId: goalSteps.runId }).from(goalSteps)
    .where(eq(goalSteps.goalId, goal.id)).orderBy(desc(goalSteps.createdAt)).limit(1);
  if (!step) return;
  const [run] = await db.select().from(runs).where(and(eq(runs.id, step.runId), eq(runs.status, "running")));
  if (run) stopRun(run.workspaceId ?? run.projectId);
}

/** Goes on with a paused or ended goal, under new limits, with what the person answered. */
export async function resumeGoal(db: Db, project: Project, id: string, limits: GoalLimits, note: string) {
  const goal = await find(db, project.id, id);
  if (goal.status === "active") return;
  await checkRoom(db, project.id);
  const written = note.trim().slice(0, MAX_OBJECTIVE);
  await db.update(goals).set({
    ...limits, status: "active", reason: null, note: written ? await clean(db, project.id, written) : null,
  }).where(eq(goals.id, id));
}

export async function deleteGoal(db: Db, project: Project, id: string) {
  const goal = await find(db, project.id, id);
  if (goal.busy) throw new GoalError(msg("Pause the goal, and wait for its step to end, before deleting it."));
  await db.delete(goals).where(eq(goals.id, id));
}
