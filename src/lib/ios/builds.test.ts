import { afterEach, expect, it, vi } from "vitest";

import { iosState, startBuild } from "./builds";

const hub = { token: "t", repository: "ada/app" };

/** Answers by "METHOD path"; anything else is not found. */
function github(answers: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const key = `${init.method ?? "GET"} ${url.replace("https://api.github.com/repos/ada/app", "")}`;
    calls.push(key);
    return key in answers ? Response.json(answers[key]) : Response.json({ message: "Not Found" }, { status: 404 });
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

it("says what is missing before a first build", async () => {
  github({});
  const state = await iosState(hub, "plenum/work", "main");
  expect(state).toMatchObject({ head: null, ready: false, runs: [] });
  expect(state.addUrl).toContain("/ada/app/new/main?filename=.github%2Fworkflows%2Fplenum-ios.yml&value=");
  expect(state.addUrl.length).toBeLessThan(8000);
});

it("starts a build on a new branch and drops the old one", async () => {
  const calls = github({
    "GET /git/ref/heads/plenum/work": { object: { sha: "abc" } },
    "GET /contents/.github/workflows/plenum-ios.yml?ref=abc": {},
    "GET /git/matching-refs/heads/plenum-ios/testflight/": [{ ref: "refs/heads/plenum-ios/testflight/1" }],
    "POST /git/refs": {},
  });
  await expect(startBuild(hub, "plenum/work", "testflight")).resolves.toBe("abc");
  expect(calls.slice(-2)).toEqual(["POST /git/refs", "DELETE /git/refs/heads/plenum-ios/testflight/1"]);
});

it("refuses a branch without the workflow file", async () => {
  github({ "GET /git/ref/heads/plenum/work": { object: { sha: "abc" } } });
  await expect(startBuild(hub, "plenum/work", "simulator")).rejects.toThrow("workflow file");
});
