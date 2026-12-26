/** Looks, mockups and specs of the design tab. Safe to import in the browser. */

export const COLORS = ["background", "surface", "text", "muted", "primary", "onPrimary", "accent"] as const;

export type Design = {
  name: string;
  summary: string;
  colors: Record<(typeof COLORS)[number], string>;
  headingFont: string;
  bodyFont: string;
  /** Corner rounding in pixels. */
  radius: number;
  /** Border width of cards and inputs in pixels. */
  border: number;
  shadow: boolean;
};

export type Screen = { name: string; html: string };
export type Idea = {
  description: string;
  title: string;
  spec: string;
  tasks: string[];
  screens: Screen[];
  /** The plan that holds the spec and the task list. */
  planId: string;
};
export type Page = { name: string; html: string };
export type Studio = { design?: Design; looks?: Design[]; idea?: Idea; page?: Page };

export const MAX_DESCRIPTION = 4_000;
export const MAX_QUESTIONS = 5;
export const MAX_SCREENS = 6;
export const MAX_TASKS = 20;

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** A font name goes into a style sheet, so only letters, digits, spaces and hyphens. */
const FONT = /^[a-z0-9 -]{1,40}$/i;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const within = (value: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(value)) || 0));

/** A look from a model or a browser, or null if it cannot be used. */
export function parseDesign(value: unknown): Design | null {
  const { name, summary, colors, headingFont, bodyFont, radius, border, shadow } = (value ?? {}) as Record<string, unknown>;
  const given = (colors ?? {}) as Record<string, unknown>;
  if (!COLORS.every((key) => typeof given[key] === "string" && HEX.test(given[key]))) return null;
  const font = (name: unknown) => (typeof name === "string" && FONT.test(name) ? name : "system-ui");
  return {
    name: text(name, 60) || "Look",
    summary: text(summary, 300),
    colors: Object.fromEntries(COLORS.map((key) => [key, given[key]])) as Design["colors"],
    headingFont: font(headingFont),
    bodyFont: font(bodyFont),
    radius: within(radius, 32),
    border: within(border, 4),
    shadow: shadow === true,
  };
}

const PLAIN: Design = {
  name: "Plain", summary: "",
  colors: {
    background: "#f7f7f8", surface: "#ffffff", text: "#18181b", muted: "#71717a",
    primary: "#2563eb", onPrimary: "#ffffff", accent: "#f59e0b",
  },
  headingFont: "system-ui", bodyFont: "system-ui", radius: 8, border: 1, shadow: false,
};

/** The look as CSS variables and the few components mockups are built from. */
export function designCss({ colors, headingFont, bodyFont, radius, border, shadow }: Design = PLAIN) {
  return `:root{--background:${colors.background};--surface:${colors.surface};--text:${colors.text};--muted:${colors.muted};` +
    `--primary:${colors.primary};--on-primary:${colors.onPrimary};--accent:${colors.accent};--radius:${radius}px}` +
    `*{box-sizing:border-box}body{margin:0;padding:16px;background:var(--background);color:var(--text);font-family:"${bodyFont}",system-ui,sans-serif;line-height:1.5}` +
    `h1,h2,h3{font-family:"${headingFont}",system-ui,sans-serif;line-height:1.2}a{color:var(--primary)}small,.muted{color:var(--muted)}` +
    `.card{background:var(--surface);border:${border}px solid color-mix(in srgb,var(--text) 15%,transparent);border-radius:var(--radius);padding:16px;margin:12px 0${shadow ? ";box-shadow:0 4px 16px #0002" : ""}}` +
    `.btn,button{background:var(--primary);color:var(--on-primary);border:0;border-radius:var(--radius);padding:8px 16px;font:inherit;cursor:pointer}` +
    `.input,input,select,textarea{background:var(--surface);color:var(--text);border:${Math.max(1, border)}px solid color-mix(in srgb,var(--text) 25%,transparent);border-radius:var(--radius);padding:8px;font:inherit;max-width:100%}` +
    `.badge{background:var(--accent);color:var(--background);border-radius:var(--radius);padding:2px 8px;font-size:12px}` +
    `.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}img{max-width:100%}`;
}

/** What every look is shown on. */
export const SAMPLE =
  '<h1>Your app</h1><p class="muted">How this look reads, with the parts an app is made of.</p>' +
  '<div class="card"><h3>Card title <span class="badge">New</span></h3><p>Some text in a card, with a <a href="#">link</a>.</p>' +
  '<div class="row"><input class="input" placeholder="Name"><button class="btn">Save</button></div></div>';

/** Scripts the page carries do not run, and it can load nothing from elsewhere. */
function sealed(body: string, css: string, script: string, nonce: string) {
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'`;
  return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>` +
    `<script nonce="${nonce}">${script}</script>${body.replace(/<meta[^>]*http-equiv[^>]*>/gi, "")}`;
}

/** Links and forms go nowhere, except from one screen to another. */
const clicks = "document.addEventListener('submit',e=>e.preventDefault(),true);document.addEventListener('click',e=>{" +
  "const go=e.target.closest('[data-go]');if(e.target.closest('a,[type=submit]'))e.preventDefault();if(!go)return;e.preventDefault();" +
  "const all=[...document.querySelectorAll('[data-screen]')];if(all.some(s=>s.dataset.screen===go.dataset.go))" +
  "all.forEach(s=>s.hidden=s.dataset.screen!==go.dataset.go)},true)";

const attribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** All screens in one document, the first one shown; `data-go="Screen name"` moves between them. */
export function mockupDocument(screens: Screen[], design: Design | undefined, nonce: string) {
  const body = screens.map((s, i) => `<section data-screen="${attribute(s.name)}"${i ? " hidden" : ""}>${s.html}</section>`).join("");
  return sealed(body, designCss(design), clicks, nonce);
}

/** A whole page made from a picture or an address, shown with its own style. */
export const pageDocument = (html: string, nonce: string) => sealed(html, "", clicks, nonce);

export const fileName = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9æøå]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "page";

/** The spec and task list in the shape of a plan, so that the plan tab can tick the steps off. */
export const planContent = ({ spec, tasks }: Pick<Idea, "spec" | "tasks">) =>
  `## Goal\n\n${spec}\n\n## Steps\n\n${tasks.map((task, i) => `${i + 1}. ${task}`).join("\n")}\n\n` +
  "## Files\n\nThe mockups are in design/mockups/.\n\n## Verify\n\nEach screen works as its mockup shows.";

/** What agents are told about the saved look. */
export function designNotes(design: Design | undefined) {
  if (!design) return undefined;
  return "The project's saved design. Use it for anything with a user interface, as variables or theme settings " +
    `rather than repeated values:\n${COLORS.map((key) => `- ${key}: ${design.colors[key]}`).join("\n")}\n` +
    `- heading font: ${design.headingFont}\n- body font: ${design.bodyFont}\n- corner radius: ${design.radius}px\n` +
    `- borders: ${design.border}px\n- shadows on cards: ${design.shadow ? "yes" : "no"}`;
}
