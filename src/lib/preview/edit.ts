/** Edits made straight in the preview, written to the source files without a model. Safe in the browser. */
export const PROPERTIES = ["color", "background-color", "font-size", "padding", "margin"] as const;
export type Property = (typeof PROPERTIES)[number];
export type Styles = Partial<Record<Property, string>>;
export type Editable = {
  /** A selector for a stylesheet, and how many elements of the page it matches. */
  selector: string;
  count: number;
  /** Set when the element holds only text. */
  text: string;
  styles: Styles;
};

export const MAX_TEXT = 500;

/** Only what the bridge builds: tags, ids, classes, `:nth-of-type()` and `>`. Escapes aside. */
function safeSelector(selector: string) {
  const bare = selector.replace(/\\[0-9a-fA-F]{1,6} ?|\\[^\n\r\f]/g, "a");
  return /^[A-Za-z0-9_\-.#:()> \u0080-\uffff]+$/.test(bare);
}

const HEX = /^#[0-9a-f]{6}$/i;
const PIXELS = /^-?\d{1,4}(\.\d{1,2})?px$/;

export const validStyle = (property: Property, value: string) =>
  property === "color" || property === "background-color" ? HEX.test(value) : PIXELS.test(value);

/** The bridge's message is from the app's page, so nothing about it is trusted. */
export function readEditable(value: unknown): Editable | null {
  const raw = (value ?? {}) as Record<string, unknown>;
  const { selector, text, count } = raw;
  if (typeof selector !== "string" || selector.length > 500 || !safeSelector(selector)) return null;
  const given = (raw.styles ?? {}) as Record<string, unknown>;
  const styles: Styles = {};
  for (const property of PROPERTIES) {
    const style = given[property];
    if (typeof style === "string" && validStyle(property, style)) styles[property] = style;
  }
  return {
    selector,
    count: typeof count === "number" && count > 0 ? Math.floor(count) : 1,
    text: typeof text === "string" && text.length <= MAX_TEXT && !/[\n\r\0]/.test(text) ? text : "",
    styles,
  };
}

/** The values that differ from what the element had, and are safe to write. */
export function changedStyles(before: Styles, now: Styles): Styles {
  return Object.fromEntries(PROPERTIES.flatMap((property) => {
    const value = now[property];
    return value && value !== before[property] && validStyle(property, value) ? [[property, value]] : [];
  }));
}

/** `!important`, so that the change wins over the rules it was made against, as it did in the preview. */
export function cssRule(selector: string, styles: Styles) {
  const lines = Object.entries(styles).map(([property, value]) => `  ${property}: ${value} !important;`);
  return `/* Edited in the Lungful preview */\n${selector} {\n${lines.join("\n")}\n}\n`;
}

export const appendRule = (content: string, rule: string) =>
  content.trim() ? `${content.replace(/\n*$/, "")}\n\n${rule}` : rule;

const MAIN_SHEET = /(^|\/)(globals?|index|app|styles?|main)\.s?css$/i;

/** The project's stylesheets, the likeliest one to be loaded everywhere first. */
export function stylesheets(paths: string[]) {
  const depth = (path: string) => path.split("/").length;
  return paths
    .filter((path) => /\.s?css$/i.test(path) && !/\.(module|min)\.s?css$|(^|\/)(dist|build|vendor)\//i.test(path))
    .sort((a, b) => Number(MAIN_SHEET.test(b)) - Number(MAIN_SHEET.test(a)) || depth(a) - depth(b) || a.localeCompare(b));
}

/** Whether `text` can replace words in source code without changing what the code does. */
export function plainText(text: string, quoteBefore = "") {
  return !/[<>{}\\\n\r]/.test(text) && !(/["'`]/.test(quoteBefore) && text.includes(quoteBefore)) &&
    !(quoteBefore === "`" && text.includes("$"));
}

/** Replaces `old` at a place a search found it. Null if it is not there, or the new text is not safe there. */
export function replaceAt(content: string, line: number, column: number, old: string, text: string) {
  const lines = content.split("\n");
  const current = lines[line - 1];
  if (current === undefined || current.slice(column, column + old.length) !== old) return null;
  if (!plainText(text, current[column - 1])) return null;
  lines[line - 1] = current.slice(0, column) + text + current.slice(column + old.length);
  return lines.join("\n");
}
