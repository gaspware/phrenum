import { msg } from "@/lib/i18n";

export const TRIGGERS = {
  "report.error": msg("The app reports an error"),
  "report.bug": msg("A tester reports a bug"),
  "ci.failed": msg("A CI check fails"),
  "app.down": msg("The live app stops answering"),
  "issue.new": msg("A new issue appears in a tracker"),
} as const;
export type Trigger = keyof typeof TRIGGERS;

export const ACTIONS = {
  plan: msg("Plan a fix for me to approve"),
  task: msg("Queue my instructions on the task board"),
} as const;
export type Action = keyof typeof ACTIONS;

/**
 * A task has a shell and the network, so only an event whose text Phrenum wrote itself may queue one.
 * The others carry text that strangers can write, and get a plan run, which only reads.
 * Neither pushes anything, so no automation can cause the event that starts another.
 */
export const actionsFor = (trigger: Trigger): Action[] => (trigger === "app.down" ? ["plan", "task"] : ["plan"]);

export const MAX_INSTRUCTIONS = 2_000;
export const MAX_AUTOMATIONS = 10;
export const MAX_PER_DAY = 20;
/** Across all of a project's automations. */
export const PROJECT_PER_DAY = 20;
