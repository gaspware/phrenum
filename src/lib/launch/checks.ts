/** The launch kit's checklist, for the browser and the server. */
import { msg } from "@/lib/i18n";

/** `task` is what the agent is asked to do; it holds nothing that was read from the site. */
export const CHECKS = [
  { id: "https", label: msg("Served over HTTPS"), task: "Make sure the site is served over HTTPS, and say what must be set up outside the code." },
  { id: "title", label: msg("Page title"), task: "Give every page a short, descriptive <title>." },
  { id: "description", label: msg("Description for search results"), task: "Add a meta description to the pages." },
  { id: "sharing", label: msg("Sharing preview with a picture"), task: "Add Open Graph and Twitter card tags, with a 1200×630 sharing picture and absolute addresses." },
  { id: "favicon", label: msg("Tab icon"), task: "Make a favicon that fits the app's look." },
  { id: "touchIcon", label: msg("Phone home screen icon"), task: "Add a 180×180 apple-touch-icon and a web app manifest with icons." },
  { id: "viewport", label: msg("Fits a phone screen"), task: "Add a viewport meta tag and check the layout on a narrow screen." },
  { id: "language", label: msg("Language is declared"), task: "Set the lang attribute on the html element." },
  { id: "robots", label: msg("robots.txt"), task: "Add a robots.txt." },
  { id: "sitemap", label: msg("Sitemap"), task: "Add a sitemap.xml of the public pages and name it in robots.txt." },
  { id: "privacy", label: msg("Privacy page"), task: "Draft a privacy page from what the code really collects, link to it, mark it as a draft for the owner to review, and leave company and contact details as visible blanks." },
] as const;

export type CheckId = (typeof CHECKS)[number]["id"];
export type SiteCheck = { title: string; description: string; image: string; checks: Record<CheckId, boolean> };

export function launchTask(missing: CheckId[]) {
  const list = CHECKS.filter((c) => missing.includes(c.id)).map((c) => `- ${c.task}`);
  return `Get this app ready to launch. Keep what is already there and add only what is missing:\n${list.join("\n")}`;
}
