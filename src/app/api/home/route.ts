import { NextResponse } from "next/server";

import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appUrl } from "@/lib/config";
import { isPin, listPins, setPin } from "@/lib/home";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  return NextResponse.json({ pins: await listPins(getDb(), user.id) });
}

/** A form from a page, which is sent back to it. Pins only say what to list; access is checked when listing. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const form = await request.formData();
  const pin = form.get("pin");
  if (!isPin(pin)) return new Response("Bad request", { status: 400 });
  await setPin(getDb(), user.id, pin, form.get("pinned") === "1");
  return NextResponse.redirect(appUrl(form.get("back") === "apps" ? "/apps" : "/"), 303);
}
