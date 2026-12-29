import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, test, vi } from "vitest";

import type { Db } from "@/db";
import * as schema from "@/db/schema";
import { MAX_VALUES, OTHER, readInsights, recordVisit } from "@/lib/insights";
import { startRun } from "@/lib/runs/engine";

import { addIdea, boardIdeas, listIdeas, setStatus, vote } from "./index";
import { planIdea } from "./task";

let db: Db;
let projectId: string;

vi.mock("@/lib/runs/engine", () => ({ startRun: vi.fn() }));

beforeAll(async () => {
  process.env.APP_ENCRYPTION_KEY = "0".repeat(64);
  const local = drizzle(new PGlite(), { schema, casing: "snake_case" });
  await migrate(local, { migrationsFolder: "drizzle" });
  db = local as unknown as Db;
  const [{ id: userId }] = await db.insert(schema.users).values({ login: "ada", role: "owner" }).returning();
  [{ id: projectId }] = await db.insert(schema.projects)
    .values({ userId, repository: "ada/app", baseBranch: "main", workingBranch: "work" }).returning();
});

test("an idea is shown once let through, takes one vote per address and becomes an untrusted plan", async () => {
  await addIdea(db, projectId, "Dark\nmode", "please");
  expect(await boardIdeas(db, projectId)).toEqual([]);
  const [{ id }] = await listIdeas(db, projectId);
  await setStatus(db, projectId, id, "open");
  await vote(db, projectId, id, "1.1.1.1");
  await vote(db, projectId, id, "1.1.1.1");
  const [idea] = await boardIdeas(db, projectId);
  expect(idea).toMatchObject({ title: "Dark mode", votes: 1 });

  vi.mocked(startRun).mockImplementation(async () => {
    const [{ id: conversationId }] = await db.insert(schema.conversations).values({ projectId, title: "t" }).returning();
    return { runId: conversationId, conversationId, done: Promise.resolve() };
  });
  await planIdea(idea, { db });
  await expect(planIdea(idea, { db })).rejects.toThrow("already");
  expect(vi.mocked(startRun).mock.calls[0][0]).toMatchObject({ untrusted: true, unattended: true });
  expect(vi.mocked(startRun).mock.calls[0][1]).toMatchObject({ mode: "plan" });
});

test("visits are counted, and made-up pages do not pile up", async () => {
  for (let i = 0; i < MAX_VALUES + 3; i++) await recordVisit(db, projectId, { path: `/p-${String.fromCharCode(97 + (i % 26))}${"x".repeat(i / 26)}`, width: 400 });
  await recordVisit(db, projectId, { path: "/p-a", inside: true });
  const seen = await readInsights(db, projectId);
  expect(seen).toMatchObject({ views: MAX_VALUES + 4, visits: MAX_VALUES + 3, devices: [["phone", MAX_VALUES + 3]] });
  expect(seen.pages).toContainEqual([OTHER, 3]);
});
