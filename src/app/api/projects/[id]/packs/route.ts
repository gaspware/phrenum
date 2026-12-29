import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";

import { projects } from "@/db/schema";
import { appUrl } from "@/lib/config";
import { PACKS } from "@/lib/packs";
import { ownProject } from "@/lib/runs/own-project";

/** Only the owner. */
export async function POST(request: Request, { params }: RouteContext<"/api/projects/[id]/packs">) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const asked = (await request.formData()).getAll("pack");
  const practicePacks = PACKS.map((pack) => pack.id).filter((id) => asked.includes(id));
  await own.db.update(projects).set({ practicePacks }).where(eq(projects.id, own.project.id));
  return NextResponse.redirect(appUrl(`/projects/${own.project.id}/settings#practice-packs`), 303);
}
