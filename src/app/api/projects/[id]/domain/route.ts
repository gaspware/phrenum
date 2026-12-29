import { eq } from "drizzle-orm";

import { projects } from "@/db/schema";
import { coolify, getConnection } from "@/lib/deploy/coolify";
import { checkDomain, parseDomain } from "@/lib/deploy/domains";
import { getTarget } from "@/lib/deploy/sftp";
import { msg } from "@/lib/i18n";
import { ownProject } from "@/lib/runs/own-project";

type Context = RouteContext<"/api/projects/[id]/domain">;

const hostOf = (address: string) => {
  try {
    return new URL(address).hostname.replace(/^\[|\]$/g, "");
  } catch {
    return "";
  }
};

/**
 * Where the domain should point, when the user hasn't said: the live application's own address,
 * the Coolify server, or the SFTP server.
 */
async function findServer({ db, user, project }: NonNullable<Awaited<ReturnType<typeof ownProject>>>, domain: string) {
  const connection = project.coolifyApp ? await getConnection(db, user.id) : null;
  if (connection) {
    const app = await coolify(connection).app(project.coolifyApp!).catch(() => null);
    const own = app?.url ? hostOf(app.url) : "";
    return { via: "coolify" as const, server: own && own !== domain ? own : hostOf(connection.url), coolify: connection.url };
  }
  const target = await getTarget(db, project.id);
  return { via: target ? "sftp" as const : null, server: target?.host ?? "", coolify: null };
}

/** The saved domain, with the records it needs and how DNS and HTTPS stand now. */
export async function GET(_: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const saved = own.project.domain;
  if (!saved) return Response.json({ domain: null });
  const { via, server, coolify } = await findServer(own, saved.name);
  return Response.json({
    domain: saved.name, server: saved.server, via, coolify,
    check: await checkDomain(saved.name, saved.server || server),
  });
}

/** `{ domain, server? }` saves; an empty domain forgets. */
export async function POST(request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body?.domain !== "string") return new Response("Invalid request", { status: 400 });
  const name = parseDomain(body.domain);
  const given = typeof body.server === "string" ? body.server.trim().toLowerCase() : "";
  // An address or a host name.
  const server = !given ? "" : /^[0-9a-f.:]+$/.test(given) && given.length <= 45 ? given : parseDomain(given);
  if ((body.domain.trim() && !name) || server === null) return new Response(msg("Enter a domain such as app.example.com."), { status: 400 });
  await own.db.update(projects).set({ domain: name ? { name, server } : null }).where(eq(projects.id, own.project.id));
  return Response.json({});
}
