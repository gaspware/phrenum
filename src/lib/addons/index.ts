/** Saving an add-on's keys as project variables. Server only. */
import { randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";

import type { Db } from "@/db";
import { projectVariables } from "@/db/schema";
import { msg } from "@/lib/i18n";
import { listVariables, saveVariables, VariableError } from "@/lib/variables";

import type { Provider } from "./catalog";

/**
 * Saves the values given; an empty one keeps what is saved. Secrets are kept from agents, and with
 * `preview` the preview gets them.
 */
export async function saveAddon(db: Db, projectId: string, provider: Provider, values: Record<string, unknown>, preview: boolean) {
  const reach = preview ? "preview" as const : "held" as const;
  const saved = new Set((await listVariables(db, projectId)).map((v) => v.name));
  const entries = [];
  const unchanged = [];
  for (const { name, secret = false, optional, generate } of provider.fields) {
    const given = values[name];
    let value = typeof given === "string" ? given.trim() : "";
    if (!value && saved.has(name)) {
      if (secret) unchanged.push(name);
      continue;
    }
    if (!value && generate) value = randomBytes(32).toString("base64url");
    if (!value) {
      if (optional) continue;
      throw new VariableError(msg(`${name} is missing.`));
    }
    entries.push({ name, value, secret, reach: secret ? reach : null });
  }
  if (entries.length) await saveVariables(db, projectId, entries);
  if (unchanged.length) {
    await db.update(projectVariables).set({ reach, secret: true })
      .where(and(eq(projectVariables.projectId, projectId), inArray(projectVariables.name, unchanged)));
  }
}

export async function removeAddon(db: Db, projectId: string, provider: Provider) {
  await db.delete(projectVariables).where(and(
    eq(projectVariables.projectId, projectId),
    inArray(projectVariables.name, provider.fields.map((f) => f.name)),
  ));
}
