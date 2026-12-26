/** iPhone builds on GitHub's Mac machines, started by pushing a `plenum-ios/…` branch. */
import { api, encodeRef, GitHubRequestError } from "@/lib/github-app";
import type { Hub } from "@/lib/github-hub";
import { msg } from "@/lib/i18n";

import { WORKFLOW, WORKFLOW_PATH } from "./workflow";

export type IosMode = "simulator" | "testflight";
export type IosRun = { id: number; mode: IosMode; sha: string; status: "running" | "passed" | "failed"; url: string; date: string };
export type IosState = {
  /** What would be built: the branch as it is on GitHub. Null when it is not there yet. */
  head: { branch: string; sha: string } | null;
  /** Whether that commit holds the workflow file. */
  ready: boolean;
  addUrl: string;
  secretsUrl: string;
  workflow: string;
  runs: IosRun[];
};

export class IosError extends Error {}

/* eslint-disable @typescript-eslint/no-explicit-any -- GitHub's answers are read field by field. */
const call = (hub: Hub, path: string, method?: string, body?: object): Promise<any> =>
  api(`/repos/${hub.repository}${path}`, hub.token, { method, body });

/** Null where GitHub answers that there is no such thing. */
const optional = (request: Promise<any>) => request.catch((error) => {
  if (error instanceof GitHubRequestError && / 404 /.test(error.message)) return null;
  throw error;
});

const headOf = async (hub: Hub, branch: string): Promise<string | null> =>
  (await optional(call(hub, `/git/ref/heads/${encodeRef(branch)}`)))?.object.sha ?? null;

const hasWorkflow = async (hub: Hub, sha: string) =>
  Boolean(await optional(call(hub, `/contents/${WORKFLOW_PATH}?ref=${sha}`)));

export async function iosState(hub: Hub, branch: string, baseBranch: string): Promise<IosState> {
  const sha = await headOf(hub, branch);
  const [ready, found] = await Promise.all([
    sha ? hasWorkflow(hub, sha) : false,
    optional(call(hub, "/actions/workflows/plenum-ios.yml/runs?per_page=10")),
  ]);
  const web = `https://github.com/${hub.repository}`;
  return {
    head: sha ? { branch, sha } : null,
    ready,
    // URLSearchParams writes a space as one byte, which keeps the link under GitHub's limit.
    addUrl: `${web}/new/${encodeRef(sha ? branch : baseBranch)}?${new URLSearchParams({ filename: WORKFLOW_PATH, value: WORKFLOW })}`,
    secretsUrl: `${web}/settings/secrets/actions`,
    workflow: WORKFLOW,
    runs: ((found?.workflow_runs ?? []) as any[]).map((run): IosRun => ({
      id: run.id,
      mode: String(run.head_branch).startsWith("plenum-ios/testflight/") ? "testflight" : "simulator",
      sha: run.head_sha,
      status: run.status !== "completed" ? "running" : run.conclusion === "success" ? "passed" : "failed",
      url: run.html_url,
      date: run.created_at,
    })),
  };
}

export async function startBuild(hub: Hub, branch: string, mode: IosMode) {
  const sha = await headOf(hub, branch);
  if (!sha) throw new IosError(msg("This branch is not on GitHub yet. Publish it first."));
  if (!(await hasWorkflow(hub, sha))) throw new IosError(msg("The workflow file is not in this branch yet."));
  // A new name every time: the app may not move a branch across changes to workflow files.
  const old: { ref: string }[] = await call(hub, `/git/matching-refs/heads/plenum-ios/${mode}/`);
  await call(hub, "/git/refs", "POST", { ref: `refs/heads/plenum-ios/${mode}/${Date.now()}`, sha });
  for (const { ref } of old) await optional(call(hub, `/git/${encodeRef(ref)}`, "DELETE"));
  return sha;
}
