/** Who is working in a project right now: each running task, its agents, what they do and cost. */
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";

import type { Db } from "@/db";
import { conversations, modelUsage, runEvents, runs } from "@/db/schema";

export type Member = {
  /** Null is the orchestrator. */
  threadId: string | null;
  name: string | null;
  title: string | null;
  status: string;
  model: string | null;
  /** The last thing it did or said. */
  activity: string;
  tokens: number;
  costUsd: number;
};

export type Team = { conversationId: string; title: string; startedAt: string; members: Member[] };

type Payload = {
  threadId?: string; agent?: string; model?: string; title?: string; slot?: string; status?: string;
  text?: string; tool?: string; input?: string;
};

/** Enough to find every agent's latest step, without reading a long run's whole history. */
const RECENT = 400;
const short = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 200);

export async function teamView(db: Db, projectId: string): Promise<Team[]> {
  const running = await db.select({ run: runs, title: conversations.title }).from(runs)
    .innerJoin(conversations, eq(conversations.id, runs.conversationId))
    .where(and(eq(runs.projectId, projectId), eq(runs.status, "running")))
    .orderBy(runs.createdAt);
  return Promise.all(running.map(async ({ run, title }) => {
    const conversationId = run.conversationId!;
    const since = and(eq(runEvents.conversationId, conversationId), gte(runEvents.createdAt, run.createdAt));
    const threadRows = await db.select().from(runEvents).where(and(since, eq(runEvents.type, "thread"))).orderBy(runEvents.id);
    const rows = await db.select().from(runEvents).where(and(since, inArray(runEvents.type, ["text", "tool"])))
      .orderBy(desc(runEvents.id)).limit(RECENT);
    const spent = await db.select({
      threadId: modelUsage.threadId,
      tokens: sql<number>`sum(${modelUsage.inputTokens} + ${modelUsage.outputTokens})`.mapWith(Number),
      costUsd: sql<number>`coalesce(sum(${modelUsage.costUsd}), 0)`.mapWith(Number),
    }).from(modelUsage).where(eq(modelUsage.runId, run.id)).groupBy(modelUsage.threadId);

    const members = new Map<string | null, Member>();
    const add = (threadId: string | null, values: Partial<Member>) => members.set(threadId, {
      threadId, name: null, title: null, status: "working", model: null, activity: "", tokens: 0, costUsd: 0,
      ...members.get(threadId), ...values,
    });
    add(null, {});
    for (const row of threadRows) {
      const p = row.payload as Payload;
      add(p.threadId!, { title: p.title ?? null, name: p.agent ?? p.slot ?? null, status: p.status ?? "working" });
    }
    // Newest first: the first one seen for an agent is its latest.
    const seen = new Set<string | null>();
    for (const row of rows) {
      const p = row.payload as Payload;
      const id = p.threadId ?? null;
      if (seen.has(id)) continue;
      seen.add(id);
      const activity = row.type === "tool" ? short(`${p.tool} ${p.input ?? ""}`) : short(p.text ?? "");
      add(id, { name: p.agent ?? members.get(id)?.name ?? null, model: p.model ?? null, activity });
    }
    for (const { threadId, tokens, costUsd } of spent) add(threadId, { tokens, costUsd });
    return { conversationId, title, startedAt: run.createdAt.toISOString(), members: [...members.values()] };
  }));
}
