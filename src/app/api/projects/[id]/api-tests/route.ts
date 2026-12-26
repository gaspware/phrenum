import { z } from "zod";

import { ApiError, send } from "@/lib/api-tester";
import { findRoutes, METHODS, SOURCES } from "@/lib/api-tester/rules";
import { scanFiles } from "@/lib/files/scan";
import { msg } from "@/lib/i18n";
import { ownCheckout } from "@/lib/runs/own-project";
import { Sandboxes } from "@/sandbox";

type Context = RouteContext<"/api/projects/[id]/api-tests">;

const body = z.object({
  method: z.enum(METHODS),
  path: z.string().startsWith("/").max(2_000),
  headers: z.record(z.string().max(200), z.string().max(4_000)),
  body: z.string().max(50_000),
});

/** The endpoints found in the code. */
export async function GET(request: Request, { params }: Context) {
  const own = await ownCheckout((await params).id, request, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  const sandbox = new Sandboxes();
  try {
    await sandbox.ensure(own.project.workspace);
    return Response.json(findRoutes(await scanFiles(sandbox, own.project.workspace, SOURCES)));
  } catch (error) {
    console.error("API tester:", (error as Error).message);
    return new Response(msg("Could not read the files"), { status: 502 });
  }
}

export async function POST(request: Request, { params }: Context) {
  const own = await ownCheckout((await params).id, request, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  const input = body.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response("Invalid request", { status: 400 });
  const port = own.project.previewPort;
  if (!port) return new Response(msg("Start the app in the preview first."), { status: 409 });
  const sandbox = new Sandboxes();
  try {
    await sandbox.ensure(own.project.workspace);
    return Response.json(await send(sandbox, own.project.workspace, port, input.data));
  } catch (error) {
    if (error instanceof ApiError) return new Response(error.message, { status: 409 });
    console.error("API tester:", (error as Error).message);
    return new Response(msg("The app did not answer. Is it running in the preview?"), { status: 502 });
  }
}
