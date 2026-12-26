/** Test and live versions on Coolify: what was tested goes live, and nothing else. */
import { api, encodeRef, GitHubRequestError } from "@/lib/github-app";
import { msg } from "@/lib/i18n";

import { CoolifyError, type coolify, type Deployment } from "./coolify";

export const ENVIRONMENTS = ["test", "live"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

const SHA = /^[0-9a-f]{40}$/i;

/** The commit that is on the test version now: the newest finished deployment's. */
export const testedCommit = (deployments: Deployment[]) =>
  deployments.find((d) => d.status === "finished" && SHA.test(d.sha))?.sha ?? null;

/** Finished deployments that can be put back, one for each commit other than the current one. */
export function rollbackTargets(deployments: Deployment[]) {
  const done = deployments.filter((d) => d.status === "finished" && SHA.test(d.sha));
  return done.filter((d, i) => d.sha !== done[0].sha && done.findIndex((other) => other.sha === d.sha) === i);
}

/** `owner/name` of a repository, however Coolify writes it. */
const slug = (repository: string) =>
  repository.replace(/\.git$/i, "").split(/[/:]/).slice(-2).join("/").toLowerCase();

export type Branches = {
  head(branch: string): Promise<string>;
  /** Moves `branch` forward to `sha`. Never drops commits. */
  forward(branch: string, sha: string): Promise<void>;
};

export function githubBranches(token: string, repository: string, call: typeof api = api): Branches {
  return {
    head: async (branch) =>
      ((await call(`/repos/${repository}/git/ref/heads/${encodeRef(branch)}`, token)) as { object: { sha: string } }).object.sha,
    async forward(branch, sha) {
      await call(`/repos/${repository}/git/refs/heads/${encodeRef(branch)}`, token, { method: "PATCH", body: { sha, force: false } });
    },
  };
}

/**
 * Deploys to live what the test version runs. When the two applications follow different
 * branches, the live branch is first moved forward to the tested commit (GitHub only).
 */
export async function promote(
  client: Pick<ReturnType<typeof coolify>, "app" | "deploy" | "deployments">,
  apps: { test: string; live: string }, repository: string, branches: () => Promise<Branches | null>,
) {
  const [test, live, deployments] = await Promise.all([
    client.app(apps.test), client.app(apps.live), client.deployments(apps.test),
  ]);
  const sha = testedCommit(deployments);
  if (!sha) throw new CoolifyError(msg("Deploy the test version first, and wait for it to finish."));
  if ([test, live].some((app) => slug(app.repository) !== repository.toLowerCase())) {
    throw new CoolifyError(msg("Both applications must build from this project's repository."));
  }
  const forge = await branches();
  if (!forge) throw new CoolifyError(msg("Promoting is only possible with GitHub. Merge on your forge, then deploy live."));
  try {
    if ((await forge.head(live.branch)) !== sha) {
      if (live.branch === test.branch) {
        throw new CoolifyError(msg("The branch has changed since the test version was deployed. Deploy test again."));
      }
      await forge.forward(live.branch, sha);
    }
  } catch (error) {
    if (!(error instanceof GitHubRequestError)) throw error;
    throw new CoolifyError(msg(`The branch ${live.branch} could not be moved to the tested version. It may have its own commits or be protected. Merge on GitHub instead.`));
  }
  return { id: await client.deploy(apps.live), sha, branch: live.branch };
}
