/** Test and live versions, from a list of deployments. Used in the browser too. */
import type { Deployment } from "./coolify";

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
