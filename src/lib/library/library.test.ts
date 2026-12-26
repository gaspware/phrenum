import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, it } from "vitest";

import * as schema from "@/db/schema";
import { packRules, packSkills, PACKS } from "@/lib/packs";
import { parseSkill } from "@/lib/skills/rules";

import { libraryTitles, listLibrary, readItem, saveItem } from "./index";

const db = drizzle(new PGlite(), { schema, casing: "snake_case" });
let owner: string, projectId: string;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  [{ id: owner }] = await db.insert(schema.users).values({ login: "a", role: "owner" }).returning();
  [{ id: projectId }] = await db.insert(schema.projects)
    .values({ userId: owner, repository: "a/b", baseBranch: "main", workingBranch: "work" }).returning();
});

it("keeps unmarked items out of a shared project", async () => {
  await saveItem(db, owner, { title: "private", content: "mine", forShared: false });
  await saveItem(db, owner, { title: "open", content: "ours", forShared: true });
  expect(await libraryTitles(db, projectId)).toEqual(["open", "private"]);
  const [{ id }] = await db.insert(schema.users).values({ login: "b", invited: true }).returning();
  await db.insert(schema.projectMembers).values({ projectId, userId: id, role: "viewer" });
  expect(await libraryTitles(db, projectId)).toEqual(["open"]);
  expect(await readItem(db, projectId, { title: "open" })).toContain("ours");
  await expect(readItem(db, projectId, { title: "private" })).rejects.toThrow();
  expect((await listLibrary(db, id)).length).toBe(0);
});

it("turns on only the chosen packs", () => {
  expect(packRules([])).toBeUndefined();
  expect(packSkills(["godot"]).map((s) => s.name)).toEqual(["godot-scene"]);
  for (const s of packSkills(PACKS.map((p) => p.id))) {
    expect(parseSkill(`---\nname: ${s.name}\ndescription: ${s.description}\n---\n${s.body}`)).not.toBeNull();
  }
});
