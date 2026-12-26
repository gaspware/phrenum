import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { Db } from "@/db";
import * as schema from "@/db/schema";
import { getBoard } from "@/lib/board";
import { addTracker, commentOnEnd, listIssues, queueIssue, syncTracker } from "@/lib/trackers";

import { addAutomation, AutomationError, fire, listAutomations } from "./index";

vi.mock("@/lib/board/runner", () => ({ kickBoard: () => {} }));

let db: Db;
let userId: string;
let projectId: string;

beforeAll(async () => {
  process.env.APP_ENCRYPTION_KEY = "0".repeat(64);
  const local = drizzle(new PGlite(), { schema, casing: "snake_case" });
  await migrate(local, { migrationsFolder: "drizzle" });
  db = local as unknown as Db;
});

beforeEach(async () => {
  await db.delete(schema.users);
  [{ id: userId }] = await db.insert(schema.users).values({ login: "ada", role: "owner" }).returning();
  [{ id: projectId }] = await db.insert(schema.projects)
    .values({ userId, repository: "ada/app", baseBranch: "main", workingBranch: "work" }).returning();
});

const down = (key: string) => fire({ db }, { projectId, trigger: "app.down", key, title: "Down" });
const queued = async () => (await getBoard(db, userId)).queued.length;
const task = { trigger: "app.down", action: "task", instructions: "Look into it", perDay: 2 };

describe("automations", () => {
  it("only lets text Lungful wrote itself queue a task", async () => {
    await expect(addAutomation(db, projectId, { ...task, trigger: "report.error" })).rejects.toThrow(AutomationError);
  });

  it("acts once per event, up to the daily limit, and not while stopped", async () => {
    await addAutomation(db, projectId, task);
    await down("a");
    await down("a");
    expect(await queued()).toBe(1);
    await down("b");
    await down("c");
    expect(await queued()).toBe(2);
    await db.delete(schema.automationFirings);
    await db.update(schema.users).set({ stoppedAt: new Date() }).where(eq(schema.users.id, userId));
    await down("d");
    expect((await listAutomations(db, projectId)).recent).toEqual([]);
  });
});

describe("trackers", () => {
  const sent: { url: string; body?: string }[] = [];
  let open = [{ id: "1", identifier: "ENG-1", title: "Broken", description: "It breaks", url: "https://linear.app/x/ENG-1" }];
  const send = (async (url: string, init?: RequestInit) => {
    sent.push({ url, body: init?.body as string });
    return Response.json({ data: { issues: { nodes: open, pageInfo: { hasNextPage: false } } } });
  }) as typeof fetch;

  it("reads open issues, queues one, comments on its end and drops closed ones", async () => {
    await addTracker(db, projectId, { kind: "linear", source: "ENG", token: "lin_key", comment: true }, send);
    const [issue] = await listIssues(db, userId);
    await queueIssue(db, userId, issue.id, false);
    expect((await getBoard(db, userId)).queued[0].prompt).toContain("ENG-1 Broken");
    expect(await listIssues(db, userId)).toEqual([]);
    await commentOnEnd(db, issue.id, "changes", null, send);
    expect(sent.at(-1)!.body).toContain("wait for review");
    open = [];
    const [tracker] = await db.select().from(schema.trackers);
    expect(tracker.config).not.toContain("lin_key");
    await syncTracker(db, tracker, send);
    expect(await db.select().from(schema.trackerIssues)).toEqual([]);
  });
});
