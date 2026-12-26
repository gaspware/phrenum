/** The home screen's pins. Projects have their own flag; tasks and apps are kept per person here. */
import { eq, inArray } from "drizzle-orm";

import type { Db } from "@/db";
import { conversations, runs, users } from "@/db/schema";
import { listApps } from "@/lib/apps";
import { findProject } from "@/lib/projects/sharing";

export const MAX_PINS = 24;
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PIN = new RegExp(`^(task|app):${ID}$`, "i");

export const isPin = (value: unknown): value is string => typeof value === "string" && PIN.test(value);

export async function listPins(db: Db, userId: string) {
  const [row] = await db.select({ pins: users.homePins }).from(users).where(eq(users.id, userId));
  return row?.pins ?? [];
}

export async function setPin(db: Db, userId: string, pin: string, pinned: boolean) {
  const pins = (await listPins(db, userId)).filter((p) => p !== pin);
  if (pinned) pins.push(pin);
  await db.update(users).set({ homePins: pins.slice(-MAX_PINS) }).where(eq(users.id, userId));
}

export type PinnedTask = { id: string; projectId: string; title: string; repository: string; running: boolean };

/** The pinned tasks and apps this person can still open. */
export async function listPinned(db: Db, userId: string) {
  const pins = await listPins(db, userId);
  const ids = (kind: "task" | "app") => pins.filter((p) => p.startsWith(`${kind}:`)).map((p) => p.slice(kind.length + 1));
  const [taskIds, appIds] = [ids("task"), ids("app")];
  const tasks: PinnedTask[] = [];
  if (taskIds.length) {
    const rows = await db.select().from(conversations).where(inArray(conversations.id, taskIds));
    const running = new Set((await db.select({ id: runs.conversationId, status: runs.status }).from(runs)
      .where(inArray(runs.conversationId, taskIds))).filter((r) => r.status === "running").map((r) => r.id));
    for (const id of taskIds) {
      const task = rows.find((r) => r.id === id);
      // Access may have been taken away since it was pinned.
      const project = task && await findProject(db, task.projectId, userId, "viewer");
      if (task && project) {
        tasks.push({ id, projectId: project.id, title: task.title, repository: project.repository, running: running.has(id) });
      }
    }
  }
  const apps = appIds.length ? (await listApps(db, userId)).filter((a) => appIds.includes(a.projectId)) : [];
  return { tasks, apps };
}
