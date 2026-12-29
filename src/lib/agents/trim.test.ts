import type { ModelMessage } from "ai";
import { describe, expect, test } from "vitest";

import { trimResults } from "./trim";

const write = (id: string, length: number): ModelMessage[] => [
  { role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName: "write", input: { path: "a", content: "x".repeat(length) } }] },
  { role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "write", output: { type: "text", value: "Written." } }] },
];

describe("trimResults", () => {
  test("leaves old file text out of calls, keeping the path and the newest", () => {
    const history = [...write("1", 100_000), ...write("2", 100_000)];
    const [first, , second] = trimResults(history);
    expect(JSON.stringify(first).length).toBeLessThan(500);
    expect(JSON.stringify(first)).toContain('"path":"a"');
    expect(second).toEqual(history[2]);
    expect(JSON.stringify(history[0]).length).toBeGreaterThan(100_000);
  });
});
