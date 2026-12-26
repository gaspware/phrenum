import { ownProject } from "@/lib/runs/own-project";
import { addTracker, listTrackers, removeTracker, TrackerError } from "@/lib/trackers";

type Context = RouteContext<"/api/projects/[id]/trackers">;

/** Adds or removes a tracker, and answers with the list as it then is. */
async function change(request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const { db, project } = own;
  const body = (await request.json().catch(() => null)) ?? {};
  try {
    if (request.method === "POST") await addTracker(db, project.id, body);
    else await removeTracker(db, project.id, String(body.id));
  } catch (error) {
    if (!(error instanceof TrackerError)) throw error;
    return new Response(error.message, { status: 400 });
  }
  return Response.json(await listTrackers(db, project.id));
}

export { change as POST, change as DELETE };
