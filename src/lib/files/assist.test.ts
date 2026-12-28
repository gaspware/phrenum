import { describe, expect, test } from "vitest";

import { outline } from "@/lib/lsp/server";

import { unfence } from "./assist";

describe("editor helpers", () => {
  test("a fence around a model's answer is removed, one inside is kept", () => {
    expect(unfence("```ts\nconst a = 1;\n```")).toBe("const a = 1;");
    expect(unfence("text\n```\ncode\n```")).toBe("text\n```\ncode\n```");
  });

  test("the outline is flattened without a function's local variables", () => {
    const range = { start: { line: 0, character: 0 }, end: { line: 0, character: 3 } };
    const item = (name: string, kind: number, children: object[] = []) => ({ name, kind, selectionRange: range, children });
    const found = outline([item("A", 5, [item("run", 6, [item("local", 13), item("inner", 12)])])]);
    expect(found.map((s) => [s.name, s.depth])).toEqual([["A", 0], ["run", 1], ["inner", 2]]);
  });
});
