import { conversationUsage } from "@/lib/agents/budget";
import { ownProject } from "@/lib/runs/own-project";
import { findConversation } from "@/lib/runs/engine";

export async function GET(request: Request, { params }: RouteContext<"/api/projects/[id]/usage">) {
  const own = await ownProject((await params).id, "viewer");
  const id = new URL(request.url).searchParams.get("conversation");
  const conversation = own && id ? await findConversation(own.db, own.project.id, id) : null;
  if (!own || !conversation) return new Response("Not found", { status: 404 });
  return Response.json(await conversationUsage(own.db, own.project.id, conversation.id));
}
