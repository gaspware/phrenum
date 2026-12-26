import { addAutomation, AutomationError, listAutomations, removeAutomation, setAutomation } from "@/lib/automations";
import { ownProject } from "@/lib/runs/own-project";

type Context = RouteContext<"/api/projects/[id]/automations">;

/** Adds, pauses or removes an automation, and answers with the list as it then is. */
async function change(request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const { db, project } = own;
  const body = (await request.json().catch(() => null)) ?? {};
  try {
    if (request.method === "POST") await addAutomation(db, project.id, body);
    else if (request.method === "PATCH") await setAutomation(db, project.id, String(body.id), body.enabled === true);
    else await removeAutomation(db, project.id, String(body.id));
  } catch (error) {
    if (!(error instanceof AutomationError)) throw error;
    return new Response(error.message, { status: 400 });
  }
  return Response.json(await listAutomations(db, project.id));
}

export { change as POST, change as PATCH, change as DELETE };
