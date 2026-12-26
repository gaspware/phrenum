import { expect, test } from "vitest";

import { isPin } from ".";

test("a pin names a task or an app by id", () => {
  const id = "0b6f7a1e-2c3d-4e5f-8a9b-0c1d2e3f4a5b";
  expect(isPin(`task:${id}`)).toBe(true);
  expect(isPin(`app:${id}`)).toBe(true);
  for (const bad of [`project:${id}`, "task:1", `task:${id}x`, null]) expect(isPin(bad)).toBe(false);
});
