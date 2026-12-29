/** What the model is sent of earlier tool calls and results. The stored history keeps them whole. */
import type { ModelMessage, ToolCallPart, ToolResultPart } from "ai";

/** The newest results and file changes, in characters, that are always sent whole. */
const KEEP = 40_000;
/**
 * The cut moves only in steps of this size: each move changes the start of the prompt, which the provider
 * then has to cache again.
 */
const BATCH = 40_000;
const SMALL = 1_000;
const DROPPED = "[An earlier result, left out to save tokens. Run the tool again if you need it.]";
const DROPPED_INPUT = "[Left out to save tokens. Read the file if you need it.]";
export const UNCHANGED = "Unchanged since you last read this: see that result above.";

/** The arguments that hold file text, by tool. */
const FILE_TEXT: Record<string, string[]> = { write: ["content"], edit: ["old", "new"] };

type Part = ToolCallPart | ToolResultPart;

/** How much of a part can be left out, counted in full. */
function size(part: Part) {
  if (part.type === "tool-result") return "value" in part.output ? JSON.stringify(part.output.value).length : 0;
  const input = part.input as Record<string, unknown> | null;
  return (FILE_TEXT[part.toolName] ?? []).reduce((sum, key) => sum + String(input?.[key] ?? "").length, 0);
}

function dropped(part: Part): Part {
  if (part.type === "tool-result") return { ...part, output: { type: "text", value: DROPPED } };
  const input = { ...(part.input as Record<string, unknown>) };
  for (const key of FILE_TEXT[part.toolName] ?? []) {
    if (String(input[key] ?? "").length > SMALL) input[key] = DROPPED_INPUT;
  }
  return { ...part, input };
}

const isPart = (part: { type: string }): part is Part => part.type === "tool-call" || part.type === "tool-result";
const parts = (messages: ModelMessage[]): { type: string }[] =>
  messages.flatMap((m): { type: string }[] => (typeof m.content === "string" ? [] : m.content));

export function trimResults(messages: ModelMessage[]): ModelMessage[] {
  const total = parts(messages).filter(isPart).reduce((sum, part) => sum + size(part), 0);
  const cut = Math.floor((total - KEEP) / BATCH) * BATCH;
  if (cut <= 0) return messages;
  let seen = 0;
  return messages.map((message): ModelMessage => {
    if (typeof message.content === "string") return message;
    const content = (message.content as { type: string }[]).map((part) => {
      if (!isPart(part)) return part;
      const length = size(part);
      seen += length;
      return seen <= cut && length > SMALL ? dropped(part) : part;
    });
    return { ...message, content } as ModelMessage;
  });
}

/** Whether that call's result is still in the messages, word for word. */
export const stillShown = (messages: ModelMessage[], toolCallId: string, output: string) =>
  parts(messages).filter(isPart).some(
    (p) => p.type === "tool-result" && p.toolCallId === toolCallId && "value" in p.output && p.output.value === output,
  );
