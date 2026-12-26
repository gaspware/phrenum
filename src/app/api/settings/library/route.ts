import { NextResponse } from "next/server";

import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appUrl } from "@/lib/config";
import { deleteItem, LibraryError, refreshItem, saveItem, setForShared } from "@/lib/library";
import { MAX_FILE, MAX_TITLE } from "@/lib/library/rules";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Forbidden", { status: 403 });
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? "");
  const db = getDb();
  let done = "saved";
  try {
    if (form.has("remove")) {
      await deleteItem(db, user.id, text("remove"));
      done = "removed";
    } else if (form.has("refresh")) {
      await refreshItem(db, user.id, text("refresh"));
    } else if (form.has("share") || form.has("unshare")) {
      await setForShared(db, user.id, text("share") || text("unshare"), form.has("share"));
    } else {
      const file = form.get("file");
      const upload = file instanceof File && file.size ? file : null;
      if (upload && upload.size > MAX_FILE) throw new LibraryError("size");
      await saveItem(db, user.id, {
        title: text("title") || upload?.name.slice(0, MAX_TITLE) || "",
        url: text("url"),
        content: upload ? await upload.text() : text("content"),
        forShared: form.has("forShared"),
      });
    }
  } catch (error) {
    if (!(error instanceof LibraryError)) throw error;
    return NextResponse.redirect(appUrl(`/settings?library=${encodeURIComponent(error.message)}#library`), 303);
  }
  return NextResponse.redirect(appUrl(`/settings?library=${done}#library`), 303);
}
