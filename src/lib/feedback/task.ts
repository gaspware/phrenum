/** Turns an idea into a task, as a report is: a plan run with no shell, web or external tools. */
import { and, eq, isNull } from "drizzle-orm";

import { getDb } from "@/db";
import { feedbackIdeas, projects } from "@/db/schema";
import { msg } from "@/lib/i18n";
import { startRun, type RunDeps } from "@/lib/runs/engine";

import { FeedbackError, ideaRequest, type Idea } from "./index";

export async function planIdea(idea: Idea, deps: RunDeps = { db: getDb() }) {
  const { db } = deps;
  const [project] = await db.select().from(projects).where(eq(projects.id, idea.projectId));
  // Marked first, so that two clicks cannot start two runs.
  const [claimed] = await db.update(feedbackIdeas).set({ status: "planned" })
    .where(and(eq(feedbackIdeas.id, idea.id), isNull(feedbackIdeas.conversationId), eq(feedbackIdeas.status, idea.status))).returning();
  if (!claimed) throw new FeedbackError(msg("This idea already has a task."));
  try {
    const started = await startRun({ ...deps, unattended: true, untrusted: true }, {
      projectId: project.id, userId: project.userId, mode: "plan", message: ideaRequest(idea),
      title: `Idea: ${idea.title}`.slice(0, 80), limits: { maxTokens: 300_000, maxUsd: null }, actor: "Feedback board",
    });
    await db.update(feedbackIdeas).set({ conversationId: started.conversationId }).where(eq(feedbackIdeas.id, idea.id));
    return started;
  } catch (error) {
    await db.update(feedbackIdeas).set({ status: idea.status }).where(eq(feedbackIdeas.id, idea.id));
    throw error;
  }
}
