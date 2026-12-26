/** iPhone builds, for the owner: agents have no way in. */
import { recordAudit } from "@/lib/audit";
import { deleteUserTokens, getUserToken, ReauthRequiredError } from "@/lib/auth/tokens";
import { github, GitHubAuthError } from "@/lib/github";
import { GitHubRequestError } from "@/lib/github-app";
import type { Hub } from "@/lib/github-hub";
import { IosError, iosState, startBuild } from "@/lib/ios/builds";
import { findConversation } from "@/lib/runs/engine";
import { ownProject } from "@/lib/runs/own-project";
import { checkoutOf } from "@/lib/workspaces";
import { msg } from "@/lib/i18n";

type Context = RouteContext<"/api/projects/[id]/ios">;
type Own = NonNullable<Awaited<ReturnType<typeof ownProject>>>;

async function handle(request: Request, { params }: Context, action: (own: Own, hub: Hub, branch: string) => Promise<Response>) {
  const own = await ownProject((await params).id);
  if (!own || own.project.forge !== "github") return new Response("Not found", { status: 404 });
  try {
    const token = await getUserToken(own.db, own.user.id, github);
    const task = new URL(request.url).searchParams.get("conversation");
    const conversation = task ? await findConversation(own.db, own.project.id, task) : undefined;
    const { workingBranch } = await checkoutOf(own.db, own.project, conversation?.workspaceId);
    return await action(own, { token, repository: own.project.repository }, workingBranch);
  } catch (error) {
    if (error instanceof GitHubAuthError) {
      await deleteUserTokens(own.db, own.user.id);
      return new Response(new ReauthRequiredError().message, { status: 401 });
    }
    if (error instanceof ReauthRequiredError) return new Response(error.message, { status: 401 });
    if (error instanceof IosError) return new Response(error.message, { status: 409 });
    if (error instanceof GitHubRequestError) {
      console.error("iPhone build:", error.message);
      return new Response(msg("GitHub refused this. Check the Lungful GitHub App's permissions."), { status: 409 });
    }
    throw error;
  }
}

export function GET(request: Request, context: Context) {
  return handle(request, context, async (own, hub, branch) =>
    Response.json(await iosState(hub, branch, own.project.baseBranch)));
}

/** `{mode: "simulator" | "testflight"}` */
export async function POST(request: Request, context: Context) {
  const mode = (await request.json().catch(() => null))?.mode;
  if (mode !== "simulator" && mode !== "testflight") return new Response("Invalid mode", { status: 400 });
  return handle(request, context, async (own, hub, branch) => {
    const sha = await startBuild(hub, branch, mode);
    await recordAudit(own.db, own.project, "deploy", `Started an iPhone build (${mode}) of ${sha.slice(0, 7)}`, own.user.login);
    return new Response(null, { status: 204 });
  });
}
