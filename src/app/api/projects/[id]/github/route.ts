import { recordAudit } from "@/lib/audit";
import { getUserToken, ReauthRequiredError } from "@/lib/auth/tokens";
import { ChangesError, commitAuthor } from "@/lib/changes";
import { withForge } from "@/lib/forges";
import { isOtherForge } from "@/lib/forges/config";
import { github } from "@/lib/github";
import { githubApp, GitHubConfigError, GitHubRequestError } from "@/lib/github-app";
import { branchStatus, describeWork, linkPullRequests, moveWork, openPullRequest, pullBranch, pushBranch, separateBranch, startFresh, updateBranch } from "@/lib/publish";
import { writeText } from "@/lib/publish-text";
import { dropCheckpoints } from "@/lib/runs/checkpoints";
import { BRANCH } from "@/lib/projects/create";
import { startFromIssue } from "@/lib/issues/start";
import { isRunActive, TerminalProjectError, RunActiveError } from "@/lib/runs/engine";
import { findProjectRepository, listProjectRepositories, repositoryDeps, repositoryView } from "@/lib/repositories";
import { ownCheckout } from "@/lib/runs/own-project";
import { listAlerts } from "@/lib/security/alerts";
import { startFix } from "@/lib/security/fix";
import { MissingKeyError, ProviderError } from "@/lib/agents/call";
import { Sandboxes } from "@/sandbox";
import { msg } from "@/lib/i18n";

export async function POST(request: Request, { params }: RouteContext<"/api/projects/[id]/github">) {
  const own = await ownCheckout((await params).id, request);
  if (!own) return new Response("Not found", { status: 404 });
  const { db, user } = own;
  // `?repo=` works on one of the project's further repositories.
  const dir = new URL(request.url).searchParams.get("repo");
  const extra = dir ? await findProjectRepository(db, own.project.id, dir) : undefined;
  if (dir && !extra) return new Response("Not found", { status: 404 });
  let project = extra ? repositoryView(own.project, extra) : own.project;
  const body = await request.json().catch(() => null);
  // Where the pull request is to go, when not the project's base branch.
  const target = typeof body?.base === "string" && body.base ? body.base : undefined;
  if (target && !BRANCH.test(target)) return new Response("Invalid branch", { status: 400 });
  if (target) project = { ...project, baseBranch: target };
  const action = body?.action;
  const confirmed = body?.confirmed === true;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const description = typeof body?.body === "string" ? body.body : "";

  if (!["status", "update", "push", "pull-request", "fresh", "suggest", "start", "issues", "fix-alert", "branches", "pull", "separate", "move"].includes(action)) {
    return new Response("Invalid action", { status: 400 });
  }
  if (["push", "pull-request", "fresh", "fix-alert"].includes(action) && !confirmed) {
    return new Response("Confirmation required", { status: 400 });
  }
  if (action === "pull-request" && (!title || title.length > 256 || description.length > 60_000)) {
    return new Response(msg("Invalid title or description"), { status: 400 });
  }
  if (["update", "push", "fresh", "pull", "separate", "move"].includes(action) && isRunActive(project.workspace)) {
    return new Response(msg("Wait for the run to finish, or stop it."), { status: 409 });
  }

  if (extra && ["start", "issues", "fix-alert", "separate", "move"].includes(action)) {
    return new Response("Invalid action", { status: 400 });
  }

  const number = body?.number;
  if (action === "start" && !(Number.isSafeInteger(number) && number > 0)) {
    return new Response("Invalid number", { status: 400 });
  }

  const base = { db, github, app: githubApp, sandbox: new Sandboxes() };
  const deps = extra ? repositoryDeps(base, extra) : base;
  const forge = withForge(deps, project.forge, user.id);
  try {
    if (action === "start") {
      const mode = body.plan === true ? "plan" : "implement";
      return Response.json(await startFromIssue(deps, project, number, mode, body.pull === true), { status: 202 });
    }
    if (action === "issues") {
      const token = await getUserToken(db, user.id, forge.github);
      return Response.json(await forge.app.listIssues!(token, project.repository));
    }
    if (action === "fix-alert") {
      if (isOtherForge(project.forge)) return new Response("Invalid action", { status: 400 });
      const token = await getUserToken(db, user.id, forge.github);
      // Read again: what the agents are told never comes from the browser.
      const alert = (await listAlerts({ token, repository: project.repository })).find((a) => a.id === body.alert);
      if (!alert) return new Response(msg("That alert is no longer open."), { status: 409 });
      return Response.json(await startFix(deps, project, alert), { status: 202 });
    }
    if (action === "status") return Response.json(await branchStatus(deps, project, body.fetch !== false, target));
    if (action === "branches") {
      const token = await getUserToken(db, user.id, forge.github);
      return Response.json(await forge.app.listBranches(token, project.repository));
    }
    if (action === "separate") {
      // Further repositories share the task's branch name, so it cannot move for one of them alone.
      if ((await listProjectRepositories(db, project.id)).length) {
        return new Response(msg("Not available for tasks across several repositories."), { status: 409 });
      }
      const moved = await separateBranch(deps, project);
      await recordAudit(db, project, "commit", `Moved changes to ${moved.branch}`, user.login);
      return Response.json(moved);
    }
    if (action === "move") {
      if ((await listProjectRepositories(db, project.id)).length) {
        return new Response(msg("Not available for tasks across several repositories."), { status: 409 });
      }
      const moved = await moveWork(deps, project, await commitAuthor(db, user.id, forge.github));
      await recordAudit(db, project, "commit", `Moved work to ${moved.branch}`, user.login);
      return Response.json(moved);
    }
    if (action === "suggest") {
      const work = await describeWork(deps, project);
      return Response.json(await writeText(db, { project, userId: user.id, work }));
    }
    if (action === "fresh") {
      await startFresh(deps, project, await commitAuthor(db, user.id, forge.github));
      // The old commits are gone from the branch, so there is nothing to undo back to.
      await dropCheckpoints(db, project.id, project.workspace);
      await recordAudit(db, project, "commit", `Started fresh from ${project.baseBranch}`, user.login);
      return Response.json({});
    }
    if (action === "push") {
      const pushed = await pushBranch(deps, project);
      await recordAudit(db, project, "push", pushed.commit, user.login);
      return Response.json(pushed);
    }
    if (action === "pull-request") {
      const opened = await openPullRequest(deps, project, title, description);
      await recordAudit(db, project, "pull_request", opened.pullRequest, user.login);
      const others = (await listProjectRepositories(db, project.id)).filter((r) => r.id !== extra?.id)
        .map((r) => repositoryView(own.project, r));
      if (others.length || extra) {
        await linkPullRequests(base, { project, url: opened.pullRequest }, extra ? [own.project, ...others] : others);
      }
      return Response.json(opened);
    }
    const author = await commitAuthor(db, user.id, forge.github);
    const updated = action === "pull"
      ? await pullBranch(deps, project, author)
      : await updateBranch(deps, project, author, confirmed, body.keepConflicts === true);
    const from = action === "pull" ? project.workingBranch : project.baseBranch;
    await recordAudit(db, project, "commit", `Updated from ${from}`, user.login);
    return Response.json(updated);
  } catch (error) {
    if (error instanceof ReauthRequiredError) return new Response(error.message, { status: 401 });
    if (error instanceof GitHubConfigError) return new Response(error.message, { status: 500 });
    if (error instanceof RunActiveError || error instanceof TerminalProjectError || error instanceof GitHubRequestError) {
      return new Response(error.message, { status: 409 });
    }
    if (error instanceof MissingKeyError || error instanceof ProviderError) {
      return new Response(error.message, { status: 409 });
    }
    if (error instanceof ChangesError) return new Response(error.message, { status: 409 });
    throw error;
  }
}
