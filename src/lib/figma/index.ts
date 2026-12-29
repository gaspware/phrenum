/** Reading frames from Figma with the owner's token. Only Figma's own hosts are called. Server only. */
import type { Upload } from "@/lib/images";
import { parseUploads } from "@/lib/images";
import { msg } from "@/lib/i18n";

export class FigmaError extends Error {}

export const FIGMA_TOKEN = "FIGMA_TOKEN";
const API = "https://api.figma.com/v1";
const MAX_LAYOUT = 24_000;
const MAX_FRAMES = 60;
const MAX_JSON = 20 * 1024 * 1024;

export type Frame = { id: string; name: string };
type Node = {
  id: string; name: string; type: string; visible?: boolean; children?: Node[]; characters?: string;
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  fills?: { type: string; visible?: boolean; color?: { r: number; g: number; b: number } }[];
  style?: { fontFamily?: string; fontSize?: number; fontWeight?: number };
  cornerRadius?: number; layoutMode?: string; itemSpacing?: number;
};

export function parseFigmaLink(link: string) {
  const url = URL.parse(link.trim());
  const key = url && /(^|\.)figma\.com$/.test(url.hostname) && /^\/(?:design|file|proto)\/([A-Za-z0-9]+)/.exec(url.pathname)?.[1];
  if (!url || !key) throw new FigmaError(msg("That is not a link to a Figma file."));
  return { key, node: url.searchParams.get("node-id")?.replaceAll("-", ":") };
}

async function call<T>(path: string, token: string, get: typeof fetch): Promise<T> {
  const response = await get(`${API}${path}`, { headers: { "x-figma-token": token }, redirect: "error", signal: AbortSignal.timeout(60_000) })
    .catch(() => null);
  if (response?.status === 403) throw new FigmaError(msg("Figma refused the token."));
  if (response?.status === 429) throw new FigmaError(msg("Figma is limiting requests. Try again in a while."));
  if (!response?.ok || Number(response.headers.get("content-length")) > MAX_JSON) throw new FigmaError(msg("Could not read the Figma file."));
  return (await response.json()) as T;
}

/** The frames on the file's pages, or just the one the link points at. */
export async function listFrames(link: string, token: string, get = fetch): Promise<Frame[]> {
  const { key, node } = parseFigmaLink(link);
  if (node) {
    const found = await call<{ nodes: Record<string, { document: Node } | null> }>(`/files/${key}/nodes?ids=${encodeURIComponent(node)}&depth=1`, token, get);
    const document = found.nodes[node]?.document;
    if (document && document.type !== "CANVAS") return [{ id: document.id, name: document.name }];
  }
  const file = await call<{ document: Node }>(`/files/${key}?depth=2`, token, get);
  return (file.document.children ?? []).filter((page) => !node || page.id === node)
    .flatMap((page) => page.children ?? [])
    .filter((n) => ["FRAME", "COMPONENT", "SECTION"].includes(n.type))
    .slice(0, MAX_FRAMES).map(({ id, name }) => ({ id, name }));
}

const hex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  `#${[r, g, b].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;

/** The frame as short lines: kind, name, place, colour, font and text, indented by depth. */
export function layoutOf(root: Node) {
  const origin = root.absoluteBoundingBox;
  const lines: string[] = [];
  let length = 0;
  const walk = (node: Node, depth: number) => {
    if (node.visible === false || length > MAX_LAYOUT) return;
    const box = node.absoluteBoundingBox;
    const fill = node.fills?.find((f) => f.visible !== false && f.type === "SOLID" && f.color);
    const image = node.fills?.some((f) => f.type === "IMAGE");
    const line = "  ".repeat(Math.min(depth, 12)) + [
      node.type.toLowerCase(), JSON.stringify(node.name.slice(0, 60)),
      box && origin && `${Math.round(box.x - origin.x)},${Math.round(box.y - origin.y)} ${Math.round(box.width)}x${Math.round(box.height)}`,
      node.layoutMode && node.layoutMode !== "NONE" && `${node.layoutMode.toLowerCase()} gap ${node.itemSpacing ?? 0}`,
      fill?.color && hex(fill.color), image && "image", node.cornerRadius && `radius ${node.cornerRadius}`,
      node.style && `${node.style.fontFamily} ${node.style.fontSize}px ${node.style.fontWeight}`,
      node.characters && `text ${JSON.stringify(node.characters.slice(0, 300))}`,
    ].filter(Boolean).join(" ");
    lines.push(line);
    length += line.length + 1;
    for (const child of node.children ?? []) walk(child, depth + 1);
  };
  walk(root, 0);
  return lines.join("\n").slice(0, MAX_LAYOUT);
}

/** One frame: its layout, and a picture of it. */
export async function readFrame(link: string, token: string, id: string, get = fetch): Promise<{ name: string; layout: string; image: Upload }> {
  const { key } = parseFigmaLink(link);
  const query = `ids=${encodeURIComponent(id)}`;
  const found = await call<{ nodes: Record<string, { document: Node } | null> }>(`/files/${key}/nodes?${query}`, token, get);
  const node = found.nodes[id]?.document;
  if (!node) throw new FigmaError(msg("Could not read the Figma file."));
  const box = node.absoluteBoundingBox;
  const scale = Math.max(0.1, Math.min(1, 1600 / Math.max(box?.width ?? 0, box?.height ?? 0, 1))).toFixed(2);
  const rendered = await call<{ images: Record<string, string | null> }>(`/images/${key}?${query}&format=png&scale=${scale}`, token, get);
  const url = URL.parse(rendered.images[id] ?? "");
  if (url?.protocol !== "https:" || !/(\.amazonaws\.com|\.figma\.com)$/.test(url.hostname)) throw new FigmaError(msg("Figma gave no picture of that frame."));
  const response = await get(url, { redirect: "error", signal: AbortSignal.timeout(60_000) }).catch(() => null);
  if (!response?.ok) throw new FigmaError(msg("Figma gave no picture of that frame."));
  const data = Buffer.from(await response.arrayBuffer()).toString("base64");
  const images = parseUploads([{ name: node.name, data }]);
  if (!images) throw new FigmaError(msg("That frame's picture is too large. Pick a smaller frame."));
  return { name: node.name, layout: layoutOf(node), image: images[0] };
}
