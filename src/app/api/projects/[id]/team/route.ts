import { ownProject } from "@/lib/runs/own-project";
import { teamView } from "@/lib/team";

/** Who is working right now. Redirecting and stopping go through the threads, queue and stop routes. */
export async function GET(_: Request, { params }: RouteContext<"/api/projects/[id]/team">) {
  const own = await ownProject((await params).id, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  return Response.json(await teamView(own.db, own.project.id));
}
