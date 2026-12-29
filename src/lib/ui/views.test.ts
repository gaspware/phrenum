import { expect, test } from "vitest";

import { VIEWS, viewFits } from "./views";

const shown = (paths: string[], services = 0) => VIEWS.map((v) => v.id).filter((id) => viewFits(id, { paths, services }));

test("a PHP site has no game or hardware tabs", () => {
  const tabs = shown(["index.php", "composer.json", "database/schema.sql"]);
  expect(tabs).toContain("database");
  expect(tabs).not.toContain("assets");
  expect(tabs).not.toContain("outputs");
});

test("a game gets assets and outputs, and CI follows its workflow files", () => {
  expect(shown(["project.godot", "player.gd"])).toEqual(expect.arrayContaining(["assets", "outputs"]));
  expect(shown([".github/workflows/ci.yml"])).toContain("ci");
  expect(viewFits("ci", undefined)).toBe(false);
});
