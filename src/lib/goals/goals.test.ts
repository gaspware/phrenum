import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";

import type { Db } from "@/db";
import * as schema from "@/db/schema";

import { parseLimits, verdictOf } from "./rules";
import { createGoal, listGoals, pauseGoal, resumeGoal, spentBy } from "./index";

describe("a step's last line", () => {
  it("is read, with the question of a blocked one", () => {
    expect(verdictOf("Report.\nGOAL: CONTINUE").state).toBe("continue");
    expect(verdictOf("**GOAL: DONE**").state).toBe("done");
    expect(verdictOf("x\nGOAL: BLOCKED: which database?")).toEqual({ state: "blocked", question: "which database?" });
    expect(verdictOf("All good.").state).toBe("unsaid");
  });
});

describe("limits", () => {
  const good = { maxSteps: 5, maxTokens: 50_000, deadline: "2027-01-02T00:00:00Z" };
  const now = new Date("2027-01-01T00:00:00Z");
  it("need a budget and a deadline ahead", () => {
    expect(parseLimits(good, now)).toMatchObject({ maxUsd: null });
    for (const bad of [{ maxSteps: 0 }, { maxTokens: 1 }, { maxUsd: -1 }, { deadline: "2026-01-01T00:00:00Z" }]) {
      expect(parseLimits({ ...good, ...bad }, now)).toBeTypeOf("string");
    }
  });
});

describe("goals", () => {
  let db: Db;
  let project: typeof schema.projects.$inferSelect;
  const limits = { maxSteps: 3, maxTokens: 100_000, maxUsd: null, deadline: new Date(Date.now() + 3_600_000) };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY = "test-key-that-is-at-least-32-characters";
    const instance = drizzle(new PGlite(), { schema, casing: "snake_case" });
    await migrate(instance, { migrationsFolder: "drizzle" });
    db = instance as unknown as Db;
    const [user] = await db.insert(schema.users).values({ githubId: 1, login: "ada" }).returning();
    [project] = await db.insert(schema.projects)
      .values({ userId: user.id, repository: "ada/app", baseBranch: "main", workingBranch: "work" }).returning();
  });

  it("are created, paused, resumed and limited in number", async () => {
    const id = await createGoal(db, project, "Ship it", limits, false);
    expect(await spentBy(db, id)).toEqual({ tokens: 0, costUsd: 0 });
    await pauseGoal(db, project, id);
    expect((await listGoals(db, project.id))[0].status).toBe("paused");
    await resumeGoal(db, project, id, limits, "use sqlite");
    expect((await listGoals(db, project.id))[0].status).toBe("active");
    await createGoal(db, project, "Two", limits, false);
    await createGoal(db, project, "Three", limits, false);
    await expect(createGoal(db, project, "Four", limits, false)).rejects.toThrow("at once");
  });
});
