import { z } from "zod";

import { BudgetError } from "@/lib/agents/budget";
import { MissingKeyError, ProviderError } from "@/lib/agents/call";
import { TranslateError, translateStrings } from "@/lib/app-i18n";
import { addStrings, catalogs, LANGUAGE, looseText, missing, PAGES, pathFor, TRANSLATIONS } from "@/lib/app-i18n/rules";
import { scanFiles } from "@/lib/files/scan";
import { msg } from "@/lib/i18n";
import { ownCheckout } from "@/lib/runs/own-project";
import { Sandboxes } from "@/sandbox";

type Context = RouteContext<"/api/projects/[id]/app-strings">;

const body = z.object({ id: z.string(), lang: z.string().regex(LANGUAGE) });

async function open(request: Request, { params }: Context) {
  const own = await ownCheckout((await params).id, request, "editor");
  if (!own) return null;
  const sandbox = new Sandboxes();
  await sandbox.ensure(own.project.workspace);
  return { own, sandbox, workspace: own.project.workspace };
}

/** The translation files found, with what each language lacks. `?loose` adds text written into pages. */
export async function GET(request: Request, context: Context) {
  const opened = await open(request, context);
  if (!opened) return new Response("Not found", { status: 404 });
  const { sandbox, workspace } = opened;
  if (new URL(request.url).searchParams.has("loose")) {
    return Response.json(looseText(await scanFiles(sandbox, workspace, PAGES)));
  }
  return Response.json(catalogs(await scanFiles(sandbox, workspace, TRANSLATIONS)).map((c) => ({
    id: c.id, source: c.source, total: Object.keys(c.strings[c.source]).length,
    languages: Object.keys(c.files).filter((l) => l !== c.source).sort()
      .map((lang) => ({ lang, missing: missing(c, lang).map((key) => (JSON.parse(key) as string[]).join(".")) })),
  })));
}

/** Translates what one language lacks and writes it into its file. */
export async function POST(request: Request, context: Context) {
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response("Invalid request", { status: 400 });
  const opened = await open(request, context);
  if (!opened) return new Response("Not found", { status: 404 });
  const { own, sandbox, workspace } = opened;
  const { id, lang } = input.data;
  const files = await scanFiles(sandbox, workspace, TRANSLATIONS);
  const catalog = catalogs(files).find((c) => c.id === id);
  if (!catalog || lang === catalog.source) return new Response("Invalid request", { status: 400 });
  const path = catalog.files[lang] ?? pathFor(id, lang);
  // A file that is there but was not read, as when it is not valid, is not written over.
  if (!catalog.files[lang] && await sandbox.readFile(workspace, path).then(() => true, () => false)) {
    return new Response(msg("That file is already there but could not be read. Fix it first."), { status: 409 });
  }
  try {
    const wanted = missing(catalog, lang).map((key) => [key, catalog.strings[catalog.source][key]] as [string, string]);
    const added = await translateStrings(own.db, own.project.id, catalog.source === "default" ? "en" : catalog.source, lang, wanted);
    await sandbox.writeFile(workspace, path, addStrings(catalog.format, files[path] ?? "", added));
    return Response.json({ path, added: Object.keys(added).length, left: wanted.length - Object.keys(added).length });
  } catch (error) {
    if (![TranslateError, BudgetError, MissingKeyError, ProviderError].some((type) => error instanceof type)) throw error;
    return new Response((error as Error).message, { status: 409 });
  }
}
