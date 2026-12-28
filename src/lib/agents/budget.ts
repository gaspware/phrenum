import { and, count, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import type { Db } from "@/db";
import { accountLimits, memberLimits, modelUsage, projectLimits, projects, runs, users } from "@/db/schema";

import { estimateCost, type CacheUse, type Slot, type Target } from "./models";

export type Limits = Omit<typeof projectLimits.$inferSelect, "projectId">;

export const DEFAULT_LIMITS: Limits = {
  runTokens: 10_000_000,
  /** A week, see `weekStart`. */
  projectTokens: 100_000_000,
  runUsd: null,
  projectUsd: null,
  maxSteps: 200,
  maxSubagentCalls: 40,
  ciRepairAttempts: 2,
};

export type LimitName =
  "run token budget" | "weekly project token budget" | "run cost budget" | "project cost budget" |
  "model step limit" | "sub-agent call limit" | "monthly cost cap" | "monthly token cap" |
  "member cost budget" | "member token budget" | "task token budget" | "task cost budget";

/** Stops the run. The message names the limit, for the conversation. */
export class BudgetError extends Error {
  /** `tokens` says how close the run was: each step is checked before it is sent. */
  constructor(readonly limit: LimitName, tokens?: { used: number; max: number; next: number }) {
    const where = limit.startsWith("member") ? "on the Server page (the server's owner can)"
      : limit.startsWith("monthly") ? "on the Usage page"
      : limit.startsWith("task") ? "in its schedule or goal" : "in project settings";
    const n = (value: number) => value.toLocaleString("en-US");
    const counts = tokens ? ` (${n(tokens.used)} of ${n(tokens.max)} used, and the next step may take ${n(tokens.next)})` : "";
    super(`Run stopped: the ${limit} was reached${counts}. Raise it ${where} to continue.`);
    this.name = "BudgetError";
  }
}

export async function getLimits(db: Db, projectId: string): Promise<Limits> {
  const [row] = await db.select().from(projectLimits).where(eq(projectLimits.projectId, projectId));
  return row ?? DEFAULT_LIMITS;
}

export async function saveLimits(db: Db, projectId: string, limits: Limits) {
  await db.insert(projectLimits).values({ projectId, ...limits })
    .onConflictDoUpdate({ target: projectLimits.projectId, set: limits });
}

export async function createRun(db: Db, projectId: string) {
  const [run] = await db.insert(runs).values({ projectId }).returning();
  return run;
}

export type AccountLimits = Omit<typeof accountLimits.$inferSelect, "userId">;

export async function getAccountLimits(db: Db, userId: string): Promise<AccountLimits> {
  const [row] = await db.select().from(accountLimits).where(eq(accountLimits.userId, userId));
  return row ?? { monthlyUsd: null, monthlyTokens: null };
}

export async function saveAccountLimits(db: Db, userId: string, limits: AccountLimits) {
  await db.insert(accountLimits).values({ userId, ...limits })
    .onConflictDoUpdate({ target: accountLimits.userId, set: limits });
}

export type MemberLimits = Omit<typeof memberLimits.$inferSelect, "userId">;

export async function getMemberLimits(db: Db, userId: string): Promise<MemberLimits> {
  const [row] = await db.select().from(memberLimits).where(eq(memberLimits.userId, userId));
  return row ?? { monthlyUsd: null, monthlyTokens: null, maxTasks: null };
}

export async function saveMemberLimits(db: Db, userId: string, limits: MemberLimits) {
  await db.insert(memberLimits).values({ userId, ...limits })
    .onConflictDoUpdate({ target: memberLimits.userId, set: limits });
}

/** Months are calendar months in UTC. */
export const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()));

/** The project token budget counts from Monday 00:00 UTC. */
export function weekStart(now = new Date()) {
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - sinceMonday));
}

export const weekEnd = (now = new Date()) => new Date(weekStart(now).getTime() + 7 * 86_400_000);

/** Call before starting a sub-agent. */
export async function countSubagentCall(db: Db, runId: string) {
  const [run] = await db.select().from(runs).where(eq(runs.id, runId));
  const { maxSubagentCalls } = await getLimits(db, run.projectId);
  const updated = await db.update(runs).set({ subagentCalls: sql`${runs.subagentCalls} + 1` })
    .where(and(eq(runs.id, runId), lt(runs.subagentCalls, maxSubagentCalls))).returning();
  if (updated.length === 0) throw new BudgetError("sub-agent call limit");
}

const totals = {
  inputTokens: sql<number>`coalesce(sum(${modelUsage.inputTokens}), 0)`.mapWith(Number),
  outputTokens: sql<number>`coalesce(sum(${modelUsage.outputTokens}), 0)`.mapWith(Number),
  costUsd: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)`.mapWith(Number),
  calls: count(),
};

/** What a conversation has used, and its latest run against that run's token limit (null is unlimited). */
export async function conversationUsage(db: Db, projectId: string, conversationId: string) {
  const ofConversation = and(eq(runs.projectId, projectId), eq(runs.conversationId, conversationId));
  const [chat] = await db.select(totals).from(modelUsage)
    .where(inArray(modelUsage.runId, db.select({ id: runs.id }).from(runs).where(ofConversation)));
  const [latest] = await db.select().from(runs).where(ofConversation).orderBy(desc(runs.createdAt)).limit(1);
  const run = latest ? await usageTotals(db, "runId", latest.id) : null;
  const week = await usageTotals(db, "projectId", projectId, weekStart());
  const limits = await getLimits(db, projectId);
  const caps = [limits.runTokens, latest?.maxTokens].filter((cap) => typeof cap === "number");
  return {
    chat: { tokens: chat.inputTokens + chat.outputTokens, costUsd: chat.costUsd },
    run: run && { tokens: run.inputTokens + run.outputTokens, limit: caps.length ? Math.min(...caps) : null },
    week: { tokens: week.inputTokens + week.outputTokens, limit: limits.projectTokens, resetsAt: weekEnd().toISOString() },
  };
}

/** Token and estimated cost totals, including calls still in flight. */
export async function usageTotals(db: Db, column: "projectId" | "runId", id: string, since?: Date) {
  const [row] = await db.select(totals).from(modelUsage)
    .where(and(eq(modelUsage[column], id), since && gte(modelUsage.createdAt, since)));
  return row;
}

type Call = Target & { projectId: string; runId: string; slot: Slot; threadId?: string; inputTokens: number; outputTokens: number;
  /** Who pays when `projectId` is not a project, as for a quick chat. */
  account?: { userId: string; repository: string };
  /** For what is not billed by the token, such as a generated sound. */
  fixedCostUsd?: number;
};

/**
 * Checks every limit and records the call's estimate in one transaction. The user row is locked,
 * so concurrent agents, in this project or another, cannot both spend the same remaining budget.
 */
export async function reserveCall(db: Db, call: Call) {
  return db.transaction(async (tx) => {
    const { account: payer, fixedCostUsd, ...use } = call;
    const [{ userId, repository }] = payer ? [payer] : await tx
      .select({ userId: projects.userId, repository: projects.repository })
      .from(projects).where(eq(projects.id, use.projectId));
    // "no key update" leaves rows that only reference the user free to be inserted.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
    const limits = await getLimits(tx, call.projectId);
    const account = await getAccountLimits(tx, userId);
    const member = await getMemberLimits(tx, userId);
    const run = await usageTotals(tx, "runId", call.runId);
    const project = await usageTotals(tx, "projectId", call.projectId);
    const week = await usageTotals(tx, "projectId", call.projectId, weekStart());
    const [month] = await tx.select(totals).from(modelUsage)
      .where(and(eq(modelUsage.userId, userId), gte(modelUsage.createdAt, monthStart())));
    const tokens = call.inputTokens + call.outputTokens;
    const costUsd = fixedCostUsd ?? estimateCost(call, call.inputTokens, call.outputTokens);
    const spent = (used: typeof run) => used.inputTokens + used.outputTokens;
    const over = (used: typeof run, max: number) => spent(used) + tokens > max;
    const reached = (limit: LimitName, used: typeof run, max: number) =>
      new BudgetError(limit, { used: spent(used), max, next: tokens });

    if (run.calls >= limits.maxSteps) throw new BudgetError("model step limit");
    if (account.monthlyTokens !== null && over(month, account.monthlyTokens)) {
      throw reached("monthly token cap", month, account.monthlyTokens);
    }
    if (member.monthlyTokens !== null && over(month, member.monthlyTokens)) {
      throw reached("member token budget", month, member.monthlyTokens);
    }
    const [own] = await tx.select({ maxTokens: runs.maxTokens, maxUsd: runs.maxUsd }).from(runs)
      .where(eq(runs.id, call.runId));
    if (own?.maxTokens != null && over(run, own.maxTokens)) throw reached("task token budget", run, own.maxTokens);
    if (limits.runTokens !== null && over(run, limits.runTokens)) throw reached("run token budget", run, limits.runTokens);
    if (limits.projectTokens !== null && over(week, limits.projectTokens)) {
      throw reached("weekly project token budget", week, limits.projectTokens);
    }
    if (costUsd !== null) {
      if (account.monthlyUsd !== null && month.costUsd + costUsd > account.monthlyUsd) {
        throw new BudgetError("monthly cost cap");
      }
      if (member.monthlyUsd !== null && month.costUsd + costUsd > member.monthlyUsd) {
        throw new BudgetError("member cost budget");
      }
      if (own?.maxUsd != null && run.costUsd + costUsd > own.maxUsd) throw new BudgetError("task cost budget");
      if (limits.runUsd !== null && run.costUsd + costUsd > limits.runUsd) throw new BudgetError("run cost budget");
      if (limits.projectUsd !== null && project.costUsd + costUsd > limits.projectUsd) {
        throw new BudgetError("project cost budget");
      }
    }
    const [row] = await tx.insert(modelUsage).values({ ...use, userId, repository, costUsd })
      .returning({ id: modelUsage.id });
    return row.id;
  });
}

/** Replaces the estimate with what the provider reported. */
export async function settleCall(
  db: Db, id: string, target: Target, inputTokens: number, outputTokens: number, cache?: CacheUse,
) {
  await db.update(modelUsage)
    .set({ inputTokens, outputTokens, costUsd: estimateCost(target, inputTokens, outputTokens, cache) })
    .where(eq(modelUsage.id, id));
}

/** The same, for a generated file, whose price the caller knows. */
export async function settleAsset(db: Db, id: string, inputTokens: number, outputTokens: number, costUsd: number) {
  await db.update(modelUsage).set({ inputTokens, outputTokens, costUsd }).where(eq(modelUsage.id, id));
}

export async function releaseCall(db: Db, id: string) {
  await db.delete(modelUsage).where(eq(modelUsage.id, id));
}
