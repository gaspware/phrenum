import { describe, expect, it } from "vitest";

import { bugReport, differs, spread } from "./bug";

describe("a recorded bug", () => {
  it("keeps the first and last pictures", () => {
    expect(spread([1, 2, 3, 4, 5, 6, 7], 4)).toEqual([1, 3, 5, 7]);
    expect(spread([1, 2], 4)).toEqual([1, 2]);
    expect(spread([1, 2], 0)).toEqual([]);
  });

  it("notices a change of the screen, not noise", () => {
    const still = new Array(400).fill(100);
    expect(differs(still, still.map(() => 105))).toBe(false);
    expect(differs(still, still.map((v, i) => (i < 10 ? 200 : v)))).toBe(true);
  });

  it("times what was said", () => {
    expect(bugReport(65, [{ at: 3, text: "I press save" }], [0, 62])).toContain("at 0:00, 1:02");
    expect(bugReport(65, [{ at: 3, text: "I press save" }], [])).toContain("[0:03] I press save");
  });
});
