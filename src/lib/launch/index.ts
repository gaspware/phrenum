/** The launch kit: what a site needs before it is shared, checked on the live page itself. */
import { guardedProbe } from "@/lib/agents/guarded-fetch";

import type { SiteCheck } from "./checks";

const MAX_PAGE = 500_000;
const MAX_HOPS = 3;

/** Follows a few redirects, each through the guard. */
async function get(address: URL, send: typeof fetch) {
  let url = address;
  for (let hop = 0; ; hop++) {
    const response = await send(url, { signal: AbortSignal.timeout(10_000), headers: { "User-Agent": "Lungful" } });
    const next = response.status >= 300 && response.status < 400 ? response.headers.get("location") : null;
    const target = next ? URL.parse(next, url) : null;
    if (!target || hop === MAX_HOPS || !["http:", "https:"].includes(target.protocol)) return { response, url };
    await response.body?.cancel();
    url = target;
  }
}

async function read(response: Response) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (response.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
    if ((size += chunk.length) >= MAX_PAGE) break;
  }
  return Buffer.concat(chunks).subarray(0, MAX_PAGE).toString("utf8");
}

const decode = (text: string) => text.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]!);

/** The attributes of each `<name …>` tag. */
function tags(html: string, name: string) {
  return [...html.matchAll(new RegExp(`<${name}\\b([^>]{0,2000})>`, "gi"))].map(([, inside]) => Object.fromEntries(
    [...inside.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)]
      .map(([, key, a, b, c]) => [key.toLowerCase(), decode(a ?? b ?? c ?? "")]),
  ));
}

export function parsePage(html: string) {
  const source = html.replace(/<!--[\s\S]*?(-->|$)/g, "");
  const metas = tags(source, "meta");
  const links = tags(source, "link");
  const meta = (name: string) => metas.find((m) => (m.name ?? m.property)?.toLowerCase() === name)?.content?.trim() ?? "";
  const rel = (value: string) => links.some((l) => l.rel?.toLowerCase().split(/\s+/).includes(value));
  return {
    title: decode(/<title[^>]*>([^<]{0,500})/i.exec(source)?.[1]?.trim() ?? ""),
    description: meta("description"),
    ogTitle: meta("og:title"),
    image: meta("og:image"),
    favicon: rel("icon"),
    touchIcon: rel("apple-touch-icon"),
    viewport: Boolean(meta("viewport")),
    language: Boolean(tags(source, "html")[0]?.lang),
    privacyLink: tags(source, "a").some((a) => /privacy|personvern/i.test(a.href ?? "")),
  };
}

/** Throws when the page cannot be fetched at all. */
export async function checkSite(address: string, send: typeof fetch = guardedProbe): Promise<SiteCheck> {
  const { response, url } = await get(new URL(address), send);
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Answered ${response.status}`);
  }
  const page = parsePage(await read(response));
  /** A file that is there, and is not the app's page served for every address. */
  const has = async (path: string) => {
    try {
      const { response } = await get(new URL(path, url), send);
      await response.body?.cancel();
      return response.ok && (path === "/privacy" || !response.headers.get("content-type")?.includes("text/html"));
    } catch {
      return false;
    }
  };
  const [robots, sitemap, favicon, privacy] = await Promise.all([
    has("/robots.txt"), has("/sitemap.xml"), page.favicon || has("/favicon.ico"), page.privacyLink || has("/privacy"),
  ]);
  const image = page.image ? URL.parse(page.image, url) : null;
  return {
    title: (page.ogTitle || page.title).slice(0, 200),
    description: page.description.slice(0, 300),
    image: image?.protocol === "https:" ? image.href : "",
    checks: {
      https: url.protocol === "https:", title: Boolean(page.title), description: Boolean(page.description),
      sharing: Boolean(page.ogTitle && page.image), favicon, touchIcon: page.touchIcon, viewport: page.viewport,
      language: page.language, robots, sitemap, privacy,
    },
  };
}
