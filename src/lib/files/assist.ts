/** The editor's own questions to a model: finishing a line, and changing selected code. */
import { randomUUID } from "node:crypto";

import type { Db } from "@/db";
import { BudgetError } from "@/lib/agents/budget";
import { callAgent } from "@/lib/agents/call";
import type { ModelClient } from "@/lib/agents/client";
import { redact } from "@/lib/agents/redact";
import { msg } from "@/lib/i18n";
import { projectEnv } from "@/lib/variables";

export type AssistRequest =
  | { kind: "complete"; path: string; before: string; after: string }
  | { kind: "edit"; path: string; before: string; selection: string; after: string; instruction: string };

export class AssistError extends Error {}

const COMPLETE = `You complete code in an editor. The user message holds a file around the cursor, marked <cursor/>.
Answer with only the text to insert at the cursor: no explanation, no code fence, nothing already there.
Keep it short, at most a few lines. Answer with nothing when there is no useful continuation.`;

const EDIT = `You change the selected part of a file, as the instruction says.
Answer with only the new text that replaces the selection: no explanation and no code fence. Keep the indentation.
Text outside <selection> is context and must not be repeated.`;

/** Removes a fence a model adds despite being told not to. */
export function unfence(text: string) {
  const fenced = /^\s*(`{3,})[^\n]*\n([\s\S]*?)\n?\1\s*$/.exec(text);
  return fenced ? fenced[2] : text;
}

export async function assist(
  db: Db, projectId: string, userId: string, request: AssistRequest, signal?: AbortSignal, client?: ModelClient,
) {
  const { path, before, after } = request;
  const edit = request.kind === "edit";
  if (edit) {
    // What is redacted on the way out would come back changed, and end up in the file.
    const { scrub } = await projectEnv(db, projectId);
    if (redact(scrub(request.selection)) !== request.selection) {
      throw new AssistError(msg("The selection holds a secret, so it is not sent to a model."));
    }
  }
  const content = edit
    ? `File: ${path}\nInstruction: ${request.instruction}\n\n${before}<selection>${request.selection}</selection>${after}`
    : `File: ${path}\n\n${before}<cursor/>${after}`;
  try {
    const response = await callAgent(db, {
      projectId, userId, runId: randomUUID(), slot: edit ? "builder" : "scout",
      instructions: edit ? EDIT : COMPLETE,
      messages: [{ role: "user", content }],
      tools: {},
      maxOutputTokens: edit ? 16_000 : 200,
      abortSignal: signal,
    }, client);
    return unfence(response.text);
  } catch (error) {
    if (error instanceof BudgetError) throw new AssistError(msg(`The ${error.limit} was reached.`));
    throw error;
  }
}
