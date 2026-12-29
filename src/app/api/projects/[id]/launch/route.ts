import { eq } from "drizzle-orm";

import { liveApps } from "@/db/schema";
import { checkSite } from "@/lib/launch";
import { ownProject } from "@/lib/runs/own-project";

/** The live address, and what the page there has for a launch. */
export async function GET(_: Request, { params }: RouteContext<"/api/projects/[id]/launch">) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const [app] = await own.db.select({ url: liveApps.url }).from(liveApps).where(eq(liveApps.projectId, own.project.id));
  const address = app?.url ?? (own.project.domain ? `https://${own.project.domain.name}/` : null);
  if (!address) return Response.json({ address: null });
  try {
    return Response.json({ address, site: await checkSite(address) });
  } catch (error) {
    console.error("Launch check failed:", error instanceof Error ? error.message : error);
    return Response.json({ address, failed: true });
  }
}
