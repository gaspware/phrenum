import { NextResponse } from "next/server";

import { appUrl } from "@/lib/config";
import { closeBoard, FeedbackError, findIdea, openBoard, setStatus } from "@/lib/feedback";
import { planIdea } from "@/lib/feedback/task";
import { msg } from "@/lib/i18n";
import { RunActiveError, TerminalProjectError } from "@/lib/runs/engine";
import { ownProject } from "@/lib/runs/own-project";

export async function POST(request: Request, { params }: RouteContext<"/api/projects/[id]/ideas">) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const { db, project } = own;
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? "");
  const page = `/projects/${project.id}/ideas`;
  try {
    if (text("action") === "open") await openBoard(db, project.id);
    if (text("action") === "close") await closeBoard(db, project.id);
    if (text("action") === "status") await setStatus(db, project.id, text("id"), text("status"));
    if (text("action") === "plan") {
      const idea = await findIdea(db, project.id, text("id"));
      if (!idea) throw new FeedbackError(msg("That idea is gone."));
      const { conversationId } = await planIdea(idea);
      return NextResponse.redirect(appUrl(`/projects/${project.id}?conversation=${conversationId}`), 303);
    }
  } catch (error) {
    const known = [FeedbackError, RunActiveError, TerminalProjectError].some((type) => error instanceof type);
    if (!known) console.error("Idea action failed:", error);
    const message = known ? (error as Error).message : "That did not work. Try again.";
    return NextResponse.redirect(appUrl(`${page}?error=${encodeURIComponent(message)}`), 303);
  }
  return NextResponse.redirect(appUrl(page), 303);
}
