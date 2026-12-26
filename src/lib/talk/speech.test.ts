import { expect, test } from "vitest";

import { MAX_SPOKEN, spoken, voiceCommand } from "./speech";

test("reads a reply without its markup or code", () => {
  expect(spoken("## Done\n- Fixed **login** in [auth](src/auth.ts).\n```ts\nx()\n```", "Code on screen.", "More on screen."))
    .toBe("Done Fixed login in auth. Code on screen.");
  const long = spoken("This is a sentence. ".repeat(60), "", "More on screen.");
  expect(long.length).toBeLessThan(MAX_SPOKEN + 30);
  expect(long.endsWith("sentence. More on screen.")).toBe(true);
});

test("only a whole sentence is a command", () => {
  expect(voiceCommand("Stop.")).toBe("stop");
  expect(voiceCommand("Avbryt")).toBe("cancel");
  expect(voiceCommand("stop the server from crashing")).toBeUndefined();
});
