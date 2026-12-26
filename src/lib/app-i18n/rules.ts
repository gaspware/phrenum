/** The translation files of the apps people build: finding them, what is missing, and writing it in. */
export type Format = "json" | "xml";
/** A key is the path to its text, as JSON, so that keys with dots in them stay whole. */
export type Strings = Record<string, string>;
export type Catalog = { id: string; format: Format; files: Record<string, string>; source: string; strings: Record<string, Strings> };

/** Translation files by where apps keep them. */
export const TRANSLATIONS = /((^|\/)(locales?|messages|lang|i18n|translations|l10n)\/.*\.(json|arb)|\.arb|(^|\/)res\/values(-[a-z]{2}(-r[A-Z]{2})?)?\/strings\.xml)$/;
export const LANGUAGE = /^[a-z]{2,3}([-_][A-Za-z]{2,4})?$/;

/** Which set a file belongs to, and its language. The set's id has `{lang}` where the language goes. */
export function placeOf(path: string): { id: string; lang: string } | null {
  const android = /^(.*res\/values)(?:-([a-z]{2}(?:-r[A-Z]{2})?))?\/strings\.xml$/.exec(path);
  if (android) return { id: `${android[1]}-{lang}/strings.xml`, lang: android[2] ?? "default" };
  if (!/\.(json|arb)$/.test(path)) return null;
  const named = /^(.*?)([a-z]{2,3}(?:[-_][A-Z]{2})?)(\.(?:json|arb))$/.exec(path);
  if (named && /(^|[/_.-])$/.test(named[1])) return { id: `${named[1]}{lang}${named[3]}`, lang: named[2] };
  const folder = /^(.*\/)([a-z]{2,3}(?:[-_][A-Z]{2})?)(\/[^/]+)$/.exec(path);
  return folder && { id: `${folder[1]}{lang}${folder[3]}`, lang: folder[2] };
}

export const pathFor = (id: string, lang: string) =>
  lang === "default" ? id.replace("-{lang}", "") : id.replace("{lang}", lang);

const XML_STRING = /<string\s+name="([^"]+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/string>)/g;

export function parseStrings(format: Format, text: string): Strings {
  const out: Strings = {};
  if (format === "xml") {
    for (const [, name, attributes, value = ""] of text.matchAll(XML_STRING)) {
      if (!/translatable="false"/.test(attributes)) out[JSON.stringify([name])] = value;
    }
    return out;
  }
  const walk = (value: unknown, path: string[]) => {
    if (typeof value === "string") out[JSON.stringify(path)] = value;
    else if (value && typeof value === "object" && !Array.isArray(value)) {
      // In ARB files, keys starting with @ describe the others.
      for (const [key, next] of Object.entries(value)) if (!key.startsWith("@")) walk(next, [...path, key]);
    }
  };
  walk(JSON.parse(text), []);
  return out;
}

export function catalogs(files: Record<string, string>): Catalog[] {
  const found = new Map<string, Catalog>();
  for (const [path, text] of Object.entries(files)) {
    const place = placeOf(path);
    if (!place) continue;
    const format: Format = path.endsWith(".xml") ? "xml" : "json";
    let strings: Strings;
    try {
      strings = parseStrings(format, text);
    } catch {
      continue;
    }
    const catalog = found.get(place.id) ?? { id: place.id, format, files: {}, source: "", strings: {} };
    catalog.files[place.lang] = path;
    catalog.strings[place.lang] = strings;
    found.set(place.id, catalog);
  }
  for (const catalog of found.values()) {
    const size = (lang: string) => Object.keys(catalog.strings[lang]).length;
    catalog.source = ["en", "default", "en-US", "en_US", "en-GB"].find((l) => catalog.strings[l])
      ?? Object.keys(catalog.strings).sort((a, b) => size(b) - size(a))[0];
  }
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export const missing = (catalog: Catalog, lang: string) =>
  Object.keys(catalog.strings[catalog.source]).filter((key) => !catalog.strings[lang]?.[key] && catalog.strings[catalog.source][key]);

/** `{name}`, `%s`, `%1$d` and tags: a translation has to keep them. */
export const placeholders = (text: string) =>
  [...text.matchAll(/\{\{?\w+\}?\}|%(\d\$)?[sdf@]|<\/?\w+[^>]*>/g)].map((m) => m[0]).sort().join(" ");

const escapeXml = (text: string) =>
  // What is already escaped, or a tag, stays.
  text.replace(/&(?!\w+;|#\d+;)/g, "&amp;").replace(/(?<!\\)(['"])(?![^<>]*>)/g, "\\$1");

/** The file's text with these added. `text` is empty for a new file. */
export function addStrings(format: Format, text: string, added: Strings) {
  if (format === "xml") {
    let out = text || '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
    for (const [key, value] of Object.entries(added)) {
      const [name] = JSON.parse(key) as string[];
      const line = `<string name="${name}">${escapeXml(value)}</string>`;
      const own = new RegExp(`<string\\s+name="${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*?(?:/>|>[\\s\\S]*?</string>)`);
      out = own.test(out) ? out.replace(own, () => line) : out.replace(/<\/resources>/, () => `    ${line}\n</resources>`);
    }
    return out;
  }
  const root = JSON.parse(text || "{}") as Record<string, unknown>;
  for (const [key, value] of Object.entries(added)) {
    const path = JSON.parse(key) as string[];
    if (path.some((part) => part === "__proto__")) continue;
    let at = root;
    for (const part of path.slice(0, -1)) {
      if (!Object.hasOwn(at, part) || typeof at[part] !== "object") at[part] = {};
      at = at[part] as Record<string, unknown>;
    }
    at[path.at(-1)!] = value;
  }
  const indent = /^\{\r?\n([ \t]+)/.exec(text)?.[1] ?? "  ";
  return `${JSON.stringify(root, null, indent)}\n`;
}

export type Loose = { file: string; line: number; text: string };
export const PAGES = /\.(tsx|jsx|vue|svelte|html)$/;
const MAX_LOOSE = 200;

/** Text written straight into pages, which no translation file can reach. A rough search. */
export function looseText(files: Record<string, string>): Loose[] {
  const found: Loose[] = [];
  const patterns = [
    />\s*([A-ZÆØÅ][^<>{}=;\n]*?[a-zæøå][^<>{}=;\n]*?)\s*<\//g,
    /\b(?:placeholder|title|alt|aria-label)="([^"{}]*[a-zæøå]{2}[^"{}]*)"/g,
  ];
  for (const [file, text] of Object.entries(files)) {
    if (/(^|\/)(node_modules|tests?|__tests__|design)\/|\.(test|spec|stories)\./.test(file)) continue;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length && found.length < MAX_LOOSE; i++) {
      for (const pattern of patterns) {
        for (const [, loose] of lines[i].matchAll(pattern)) found.push({ file, line: i + 1, text: loose.slice(0, 100) });
      }
    }
  }
  return found.slice(0, MAX_LOOSE);
}
