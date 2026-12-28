/**
 * The RAM that all sandboxes and terminal agents on the server may be given together, so that their
 * limits do not add up to more than it has. Computers added as runners are not counted here.
 */
import os from "node:os";

import { sandboxConfig } from "./config";
import type { Docker } from "./docker";
import { stopUnusedServices } from "./environment";
import * as sandboxUse from "./limit";

/** Left for Phrenum, its database and the system. */
const RESERVED = 1536 * 1024 * 1024;
const SANDBOX = /^\/plenum-sandbox-(.+)$/;
const AGENT = /^\/plenum-(claude|codex|vibe|lumo|opencode|copilot)-(.+)$/;

export function memoryBudget(env: Record<string, string | undefined> = process.env, total = os.totalmem()) {
  const set = Number(env.SANDBOX_TOTAL_MEMORY_MB);
  return set > 0 ? set * 1024 * 1024 : Math.max(0, total - RESERVED);
}

/** How many sandboxes of the default size may run at once: the set number, or fewer if RAM is short. */
export function taskLimit(env: Record<string, string | undefined> = process.env) {
  const { maxRunning, memoryBytes } = sandboxConfig(env);
  return Math.max(1, Math.min(maxRunning, Math.floor(memoryBudget(env) / memoryBytes)));
}

/** Stops the longest unused containers until one of `adding` bytes fits. One alone always may start. */
export async function makeRoom(docker: Docker, adding: number, budget = memoryBudget()) {
  const list = async (label: string) => {
    const filters = encodeURIComponent(JSON.stringify({ label: [label], status: ["running"] }));
    return (await docker.call<{ Names: string[] }[]>("GET", `/containers/json?filters=${filters}`)) ?? [];
  };
  const names = [...await list("plenum.project"), ...await list("plenum.claude")].flatMap((c) => c.Names);
  const running = (await Promise.all(names.map(async (name) => {
    const sandbox = name.match(SANDBOX)?.[1];
    const agent = name.match(AGENT);
    const key = sandbox ?? (agent && `${agent[1]}:${agent[2]}`);
    if (!key) return [];
    // Gone since it was listed: nothing to count.
    const found = await docker.call<{ HostConfig?: { Memory?: number } }>("GET", `/containers${name}/json`, undefined, [404]);
    return [{ key, name, sandbox, memory: found?.HostConfig?.Memory ?? 0 }];
  }))).flat();
  for (const { name, sandbox, memory } of sandboxUse.toFree(running, adding, budget)) {
    await docker.call("POST", `/containers${name}/stop?t=5`, undefined, [404]);
    if (sandbox) await stopUnusedServices(docker, sandbox);
    console.log(`Stopped an idle container to free ${Math.round(memory / 1024 / 1024)} MB of RAM.`);
  }
}
