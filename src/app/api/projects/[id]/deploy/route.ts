import { eq } from "drizzle-orm";

import { projects } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { getUserToken } from "@/lib/auth/tokens";
import { coolify, CoolifyError, getConnection, isAppId } from "@/lib/deploy/coolify";
import { githubBranches, promote } from "@/lib/deploy/environments";
import { isOtherForge } from "@/lib/forges/config";
import { github } from "@/lib/github";
import { ownProject } from "@/lib/runs/own-project";
import { msg } from "@/lib/i18n";

type Context = RouteContext<"/api/projects/[id]/deploy">;

async function connect(id: string) {
  const own = await ownProject(id);
  if (!own) return new Response("Not found", { status: 404 });
  const connection = await getConnection(own.db, own.user.id);
  if (!connection) return new Response(msg("Connect Coolify in Settings first."), { status: 409 });
  return { ...own, client: coolify(connection) };
}

async function answer(task: () => Promise<unknown>) {
  try {
    return Response.json(await task());
  } catch (error) {
    if (error instanceof CoolifyError) return new Response(error.message, { status: 502 });
    throw error;
  }
}

/**
 * The applications, and the status and deployments of the test and live ones;
 * `?env=&log=<deployment>` or `?env=&log=app` for a log.
 */
export async function GET(request: Request, { params }: Context) {
  const own = await connect((await params).id);
  if (own instanceof Response) return own;
  const { client, project } = own;
  const query = new URL(request.url).searchParams;
  const log = query.get("log");
  const uuids = { test: project.coolifyTestApp, live: project.coolifyApp };
  return answer(async () => {
    if (log) {
      const uuid = uuids[query.get("env") === "test" ? "test" : "live"];
      if (!uuid) return { log: "" };
      if (log === "app") return { log: await client.appLog(uuid) };
      // Only this application's deployments, whatever the browser names.
      const deployments = await client.deployments(uuid);
      return { log: deployments.some((d) => d.id === log) ? await client.deploymentLog(log) : "" };
    }
    const environment = async (uuid: string | null) => {
      if (!uuid) return null;
      const [app, deployments] = await Promise.all([client.app(uuid), client.deployments(uuid)]);
      return { app, deployments };
    };
    const [apps, test, live] = await Promise.all([client.apps(), environment(uuids.test), environment(uuids.live)]);
    return { apps, test, live };
  });
}

/**
 * `{ env, app }` chooses (or, with null, forgets) an application; `{ env }` deploys it.
 * `{ action: "promote" }` puts the tested version live, and `{ action: "rollback", commit }`
 * an earlier one. Both need `confirmed`.
 */
export async function POST(request: Request, { params }: Context) {
  const own = await connect((await params).id);
  if (own instanceof Response) return own;
  const { client, db, project, user } = own;
  const body = await request.json().catch(() => null);
  const env = body?.env === "test" ? "test" : "live";
  if (body && "app" in body) {
    const app = typeof body.app === "string" && isAppId(body.app) ? body.app : null;
    const other = env === "test" ? project.coolifyApp : project.coolifyTestApp;
    if (app && app === other) return new Response(msg("Test and live need two different applications."), { status: 409 });
    await db.update(projects).set(env === "test" ? { coolifyTestApp: app } : { coolifyApp: app }).where(eq(projects.id, project.id));
    return Response.json({});
  }
  if (body?.action === "promote") {
    const { coolifyTestApp: test, coolifyApp: live } = project;
    if (body.confirmed !== true || !test || !live) return new Response(msg("Choose an application first."), { status: 409 });
    return answer(async () => {
      const done = await promote(client, { test, live }, project.repository, async () =>
        isOtherForge(project.forge) ? null : githubBranches(await getUserToken(db, user.id, github), project.repository));
      await recordAudit(db, project, "deploy", `promote ${done.sha.slice(0, 12)} to ${done.branch}`, user.login);
      return { id: done.id };
    });
  }
  const uuid = env === "test" ? project.coolifyTestApp : project.coolifyApp;
  if (!uuid) return new Response(msg("Choose an application first."), { status: 409 });
  if (body?.action === "rollback") {
    const { commit, confirmed } = body;
    if (confirmed !== true || typeof commit !== "string" || !/^[0-9a-f]{40}$/i.test(commit)) {
      return new Response("Invalid request", { status: 400 });
    }
    return answer(async () => {
      const id = await client.rollback(uuid, commit);
      await recordAudit(db, project, "deploy", `roll back ${env} to ${commit.slice(0, 12)}`, user.login);
      return { id };
    });
  }
  return answer(async () => {
    const id = await client.deploy(uuid);
    await recordAudit(db, project, "deploy", `${env} ${uuid}`, user.login);
    return { id };
  });
}
