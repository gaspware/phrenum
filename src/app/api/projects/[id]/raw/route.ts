import { imageType, MAX_TRANSFER_BYTES } from "@/lib/files/raw";
import { isWorkbookPath, WORKBOOK_NOTICE } from "@/lib/files/vba";
import { msg } from "@/lib/i18n";
import { ownCheckout } from "@/lib/runs/own-project";
import { Sandboxes } from "@/sandbox";

type Context = RouteContext<"/api/projects/[id]/raw">;

const failed = (error: unknown) => new Response(error instanceof Error ? error.message : "Request failed", { status: 400 });

/** `?path=` shows a picture; with `&download`, any file is saved instead. */
export async function GET(request: Request, { params }: Context) {
  const own = await ownCheckout((await params).id, request, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const path = url.searchParams.get("path");
  if (!path) return new Response("Missing path", { status: 400 });
  if (isWorkbookPath(path)) return new Response(WORKBOOK_NOTICE, { status: 400 });
  const type = url.searchParams.has("download") ? undefined : imageType(path);
  if (!type && !url.searchParams.has("download")) return new Response("Invalid request", { status: 400 });
  const sandbox = new Sandboxes();
  try {
    await sandbox.ensure(own.project.workspace);
    const data = await sandbox.readFile(own.project.workspace, path, MAX_TRANSFER_BYTES);
    const name = encodeURIComponent(path.slice(path.lastIndexOf("/") + 1));
    return new Response(new Uint8Array(data), {
      headers: {
        // Repository files never render as pages on Phrenum's own address.
        "content-type": type ?? "application/octet-stream",
        "content-disposition": `${type ? "inline" : "attachment"}; filename*=UTF-8''${name}`,
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return failed(error);
  }
}

/** A form with `file` and the `path` to write it to. */
export async function POST(request: Request, { params }: Context) {
  const own = await ownCheckout((await params).id, request, "editor");
  if (!own) return new Response("Not found", { status: 404 });
  // Turned away before the body is read into memory.
  if (Number(request.headers.get("content-length")) > MAX_TRANSFER_BYTES + 64 * 1024) {
    return new Response(msg("File is too large"), { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const path = form?.get("path");
  if (!(file instanceof File) || typeof path !== "string" || !path || path.length > 4096) {
    return new Response("Invalid request", { status: 400 });
  }
  if (file.size > MAX_TRANSFER_BYTES) return new Response(msg("File is too large"), { status: 413 });
  if (isWorkbookPath(path)) return new Response(WORKBOOK_NOTICE, { status: 400 });
  const sandbox = new Sandboxes();
  try {
    await sandbox.ensure(own.project.workspace);
    const data = Buffer.from(await file.arrayBuffer());
    await sandbox.writeFile(own.project.workspace, path, data, undefined, MAX_TRANSFER_BYTES);
    return new Response(null, { status: 204 });
  } catch (error) {
    return failed(error);
  }
}
