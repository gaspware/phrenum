import { expect, test } from "vitest";

import { guessMode } from "./start-box";

test.each([
  ["Add a dark mode", "implement"],
  ["Can you add a dark mode?", "implement"],
  ["The export button is broken, fix it", "implement"],
  ["Show a message when the upload fails", "implement"],
  ["yes, do the second one", "implement"],
  ["Gjør knappen blå", "implement"],
  ["Plan a move to Postgres", "plan"],
  ["How should we store the images?", "plan"],
  ["Lag en plan for innlogging", "plan"],
  ["The export button does nothing on Safari", "debug"],
  ["Why does the build keep failing?", "debug"],
  ["Innloggingen virker ikke", "debug"],
  ["What does the runner do?", "ask"],
  ["Explain how this project is put together.", "ask"],
  ["Is there a rate limit?", "ask"],
  ["Hvor lagres bildene", "ask"],
])("%s: %s", (message, mode) => {
  expect(guessMode(message)).toBe(mode);
});
