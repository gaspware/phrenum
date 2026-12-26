import { redirect } from "next/navigation";

/** The summary is part of the inbox. Kept for links in notifications already sent. */
export default function Summary() {
  redirect("/inbox#done");
}
