import { describe, expect, it, vi } from "vitest";

import type { App, Deployment } from "./coolify";
import { promote, type Branches } from "./environments";
import { rollbackTargets, testedCommit } from "./versions";

const a = "a".repeat(40);
const b = "b".repeat(40);
const deployment = (id: string, sha: string, status = "finished"): Deployment => ({ id, sha, status, commit: sha.slice(0, 12), at: "" });
const app = (branch: string): App => ({ uuid: branch, name: branch, status: "", url: null, repository: "o/r", branch });

describe("test and live", () => {
  it("finds what was tested and what can be put back", () => {
    const list = [deployment("3", b, "failed"), deployment("2", b), deployment("1", a)];
    expect(testedCommit(list)).toBe(b);
    expect(testedCommit([deployment("1", "HEAD")])).toBeNull();
    expect(rollbackTargets(list).map((d) => d.id)).toEqual(["1"]);
  });

  const run = (testBranch: string, liveBranch: string, head: string) => {
    const client = {
      app: vi.fn(async (uuid: string) => app(uuid === "t" ? testBranch : liveBranch)),
      deployments: vi.fn(async () => [deployment("1", a)]),
      deploy: vi.fn(async () => "new"),
    };
    const forge: Branches = { head: vi.fn(async () => head), forward: vi.fn(async () => {}) };
    return { client, forge, done: promote(client, { test: "t", live: "l" }, "o/r", async () => forge) };
  };

  it("moves the live branch forward to the tested commit, then deploys", async () => {
    const { client, forge, done } = run("next", "main", b);
    expect(await done).toEqual({ id: "new", sha: a, branch: "main" });
    expect(forge.forward).toHaveBeenCalledWith("main", a);
    expect(client.deploy).toHaveBeenCalledWith("l");
  });

  it("deploys nothing untested when both follow one branch that has moved", async () => {
    const { client, done } = run("main", "main", b);
    await expect(done).rejects.toThrow("changed since the test version");
    expect(client.deploy).not.toHaveBeenCalled();
  });
});
