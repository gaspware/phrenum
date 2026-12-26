import { removeAddon, saveAddon } from "@/lib/addons";
import { findProvider } from "@/lib/addons/catalog";
import { ownProject } from "@/lib/runs/own-project";
import { listVariables, VariableError } from "@/lib/variables";

type Context = RouteContext<"/api/projects/[id]/addons">;
type Own = NonNullable<Awaited<ReturnType<typeof ownProject>>>;

/** Which variables are set, and whether the preview gets them. No values. */
async function state({ db, project }: Own) {
  return Response.json((await listVariables(db, project.id)).map(({ name, reach }) => ({ name, reach })));
}

export async function GET(_request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  return own ? state(own) : new Response("Not found", { status: 404 });
}

export async function POST(request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const body = await request.json().catch(() => null);
  const provider = findProvider(body?.provider);
  if (!provider || typeof body.values !== "object" || !body.values) return new Response("Invalid add-on", { status: 400 });
  try {
    await saveAddon(own.db, own.project.id, provider, body.values, body.preview === true);
  } catch (error) {
    if (error instanceof VariableError) return new Response(error.message, { status: 400 });
    throw error;
  }
  return state(own);
}

export async function DELETE(request: Request, { params }: Context) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  const provider = findProvider((await request.json().catch(() => null))?.provider);
  if (!provider) return new Response("Invalid add-on", { status: 400 });
  await removeAddon(own.db, own.project.id, provider);
  return state(own);
}
