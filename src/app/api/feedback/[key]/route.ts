import { NextResponse } from "next/server";

import { getDb } from "@/db";
import { clientAddress, mayTry } from "@/lib/auth/rate-limit";
import { appUrl } from "@/lib/config";
import { addIdea, FeedbackError, findBoard, vote } from "@/lib/feedback";
import { msg } from "@/lib/i18n";
import { readLimited } from "@/lib/request-body";

const MAX_BODY = 10_000;

/** Public: the board's two forms, `idea` and `vote`. They come from Phrenum's own page. */
export async function POST(request: Request, { params }: RouteContext<"/api/feedback/[key]">) {
  const { key } = await params;
  const db = getDb();
  const board = await findBoard(db, key);
  if (!board) return new Response("Not found", { status: 404 });
  const back = (query = "") => NextResponse.redirect(appUrl(`/feedback/${key}${query}`), 303);
  const refuse = (message: string) => back(`?problem=${encodeURIComponent(message)}`);
  const body = await readLimited(request, MAX_BODY);
  if (body === null) return new Response("Too large", { status: 413 });
  const address = clientAddress(request.headers) ?? "";
  // The board's own forms send this encoding.
  const form = new URLSearchParams(body);
  const idea = String(form.get("vote") ?? "");
  if (idea) {
    if (!mayTry(`vote-from:${address}`, 60)) return refuse(msg("Too many tries. Wait a while."));
    await vote(db, board.id, idea, address);
    return back();
  }
  // Per address, and per board for those that hide theirs.
  if (!mayTry(`idea-from:${address}`, 5) || !mayTry(`idea:${board.id}`, 30)) return refuse(msg("Too many tries. Wait a while."));
  try {
    await addIdea(db, board.id, form.get("title"), form.get("details"));
  } catch (error) {
    if (error instanceof FeedbackError) return refuse(error.message);
    throw error;
  }
  return back("?sent=1");
}
