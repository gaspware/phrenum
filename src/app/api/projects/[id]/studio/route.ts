import { BudgetError } from "@/lib/agents/budget";
import { MissingKeyError, ProviderError } from "@/lib/agents/call";
import { getLocale } from "@/lib/i18n/server";
import { parseUploads } from "@/lib/images";
import { ownProject } from "@/lib/runs/own-project";
import { askQuestions, getStudio, makePage, proposeLooks, saveStudio, StudioError, writeIdea } from "@/lib/studio";
import { parseDesign } from "@/lib/studio/rules";

type Context = RouteContext<"/api/projects/[id]/studio">;

export async function GET(_request: Request, { params }: Context) {
  const own = await ownProject((await params).id, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  return Response.json(await getStudio(own.db, own.project.id));
}

export async function POST(request: Request, { params }: Context) {
  const own = await ownProject((await params).id, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  const { db, project } = own;
  const body = await request.json().catch(() => null);
  const images = parseUploads(body?.images);
  if (!body || !images) return new Response("Invalid request", { status: 400 });
  try {
    const locale = await getLocale();
    switch (body.action) {
      case "questions":
        return Response.json({ questions: await askQuestions(db, project, body.description, locale) });
      case "idea":
        await writeIdea(db, project, body.description, body.answers, locale);
        break;
      case "looks":
        await proposeLooks(db, project, body.wishes, locale);
        break;
      case "design": {
        const design = parseDesign(body.design);
        if (!design) return new Response("Invalid request", { status: 400 });
        await saveStudio(db, project.id, { design });
        break;
      }
      case "page":
        await makePage(db, project, { address: body.address, notes: body.notes, images }, locale);
        break;
      default:
        return new Response("Invalid request", { status: 400 });
    }
  } catch (error) {
    if (![StudioError, BudgetError, MissingKeyError, ProviderError].some((type) => error instanceof type)) throw error;
    return new Response((error as Error).message, { status: 409 });
  }
  return Response.json(await getStudio(db, project.id));
}
