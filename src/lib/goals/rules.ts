/** What a goal may hold, and how a step says where it stands. Safe to import in the browser. */
import { msg } from "@/lib/i18n";

export const MAX_OBJECTIVE = 4_000;
export const MAX_ACTIVE_GOALS = 3;
export const MAX_STEPS = 50;
export const DEFAULT_STEPS = 10;
export const DEFAULT_GOAL_TOKENS = 1_000_000;
export const MAX_DAYS = 30;

/** `ended`: the budget, the deadline or the step limit ran out. */
export type GoalStatus = "active" | "paused" | "done" | "ended";

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: msg("Working"),
  paused: msg("Paused"),
  done: msg("Reached"),
  ended: msg("Out of budget or time"),
};

export type GoalLimits = { maxSteps: number; maxTokens: number; maxUsd: number | null; deadline: Date };

/** The limits as they will be stored, or a message saying what is wrong. */
export function parseLimits(body: unknown, now = new Date()): GoalLimits | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const maxSteps = Number(b.maxSteps);
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_STEPS) return msg(`Set between 1 and ${MAX_STEPS} steps.`);
  const maxTokens = Number(b.maxTokens);
  if (!Number.isInteger(maxTokens) || maxTokens < 10_000 || maxTokens > 100_000_000) {
    return msg("Set a token budget between 10,000 and 100,000,000.");
  }
  const maxUsd = b.maxUsd === null || b.maxUsd === undefined || b.maxUsd === "" ? null : Number(b.maxUsd);
  if (maxUsd !== null && !(maxUsd > 0 && maxUsd <= 10_000)) return msg("The cost limit must be more than $0, or left empty.");
  const deadline = new Date(typeof b.deadline === "string" ? b.deadline : NaN);
  const ahead = deadline.getTime() - now.getTime();
  if (!(ahead > 0 && ahead <= MAX_DAYS * 86_400_000)) return msg(`Set a deadline within the next ${MAX_DAYS} days.`);
  return { maxSteps, maxTokens, maxUsd, deadline };
}

export type Verdict = { state: "done" | "continue" | "blocked" | "unsaid"; question?: string };

/** The last `GOAL:` line of a step's answer. */
export function verdictOf(answer: string): Verdict {
  const last = [...answer.matchAll(/^\W*GOAL:\s*(DONE|CONTINUE|BLOCKED)\b[\s:.-]*(.*)$/gim)].at(-1);
  if (!last) return { state: "unsaid" };
  const state = last[1].toLowerCase() as "done" | "continue" | "blocked";
  return { state, question: state === "blocked" ? last[2].replace(/\*+$/, "").trim() : undefined };
}
