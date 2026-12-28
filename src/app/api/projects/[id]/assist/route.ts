import { assist, AssistError, type AssistRequest } from "@/lib/files/assist";
import { ownProject } from "@/lib/runs/own-project";

const MAX_CONTEXT = 8_000;
const MAX_SELECTION = 45_000;

const text = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

export async function POST(request: Request, { params }: RouteContext<"/api/projects/[id]/assist">) {
  const own = await ownProject((await params).id, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  const body = await request.json().catch(() => null);
  const { kind, path, before, after, selection, instruction } = body ?? {};
  const valid = text(path, 4096) && text(before, MAX_CONTEXT) && text(after, MAX_CONTEXT)
    && (kind === "complete" || (kind === "edit" && text(selection, MAX_SELECTION) && text(instruction, 4000) && instruction.trim()));
  if (!valid) return new Response("Invalid request", { status: 400 });
  try {
    const answer = await assist(own.db, own.project.id, own.user.id, body as AssistRequest, request.signal);
    return Response.json({ text: answer });
  } catch (error) {
    if (!(error instanceof AssistError)) console.error("Editor assist failed:", error instanceof Error ? error.name : "");
    return new Response(error instanceof Error ? error.message : "Request failed", { status: 400 });
  }
}
