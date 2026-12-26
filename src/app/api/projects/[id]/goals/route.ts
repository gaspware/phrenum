import { createGoal, deleteGoal, GoalError, listGoals, pauseGoal, resumeGoal } from "@/lib/goals";
import { parseLimits } from "@/lib/goals/rules";
import { kickGoals } from "@/lib/goals/runner";
import { ownProject } from "@/lib/runs/own-project";

type Context = RouteContext<"/api/projects/[id]/goals">;
type Own = NonNullable<Awaited<ReturnType<typeof ownProject>>>;

/** Makes a change and answers with the new list. Owner only: a goal spends the owner's budget. */
async function change({ params }: Context, task: (own: Own) => Promise<unknown>) {
  const own = await ownProject((await params).id);
  if (!own) return new Response("Not found", { status: 404 });
  try {
    await task(own);
  } catch (error) {
    if (error instanceof GoalError) return new Response(error.message, { status: 400 });
    throw error;
  }
  return Response.json(await listGoals(own.db, own.project.id));
}

const body = (request: Request) => request.json().catch(() => null);

export function GET(_: Request, context: Context) {
  return change(context, async () => {});
}

export async function POST(request: Request, context: Context) {
  const sent = await body(request);
  const limits = parseLimits(sent);
  if (typeof limits === "string") return new Response(limits, { status: 400 });
  return change(context, async ({ db, project }) => {
    await createGoal(db, project, typeof sent.objective === "string" ? sent.objective : "", limits, sent.openPullRequest === true);
    kickGoals();
  });
}

/** `{ id, pause: true }`, or `{ id, resume: true }` with new limits and an optional `note`. */
export async function PATCH(request: Request, context: Context) {
  const sent = await body(request);
  const id = typeof sent?.id === "string" ? sent.id : "";
  if (sent?.pause === true) return change(context, ({ db, project }) => pauseGoal(db, project, id));
  if (sent?.resume !== true) return new Response("Invalid change", { status: 400 });
  const limits = parseLimits(sent);
  if (typeof limits === "string") return new Response(limits, { status: 400 });
  return change(context, async ({ db, project }) => {
    await resumeGoal(db, project, id, limits, typeof sent.note === "string" ? sent.note : "");
    kickGoals();
  });
}

export async function DELETE(request: Request, context: Context) {
  const sent = await body(request);
  return change(context, ({ db, project }) => deleteGoal(db, project, typeof sent?.id === "string" ? sent.id : ""));
}
