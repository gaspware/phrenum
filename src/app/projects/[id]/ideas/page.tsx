import { notFound, redirect } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { Alert, appTabs, Card, Page, Tabs } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { findOwnProject } from "@/lib/agents/project";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appUrl } from "@/lib/config";
import { listIdeas, type Status } from "@/lib/feedback";
import { msg } from "@/lib/i18n";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const generateMetadata = async () => ({ title: (await getT())(msg("Ideas")) });

export default async function Ideas({ params, searchParams }: PageProps<"/projects/[id]/ideas">) {
  const tr = await getT();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const db = getDb();
  const project = await findOwnProject(db, (await params).id, user.id);
  if (!project) notFound();
  const [ideas, { error }] = await Promise.all([listIdeas(db, project.id), searchParams]);
  const action = `/api/projects/${project.id}/ideas`;
  const board = project.feedbackKey ? appUrl(`/feedback/${project.feedbackKey}`).href : null;
  const button = (name: string, label: string, values: Record<string, string> = {}, main = false) => (
    <form method="post" action={action}>
      {Object.entries(values).map(([field, value]) => <input key={field} type="hidden" name={field} value={value} />)}
      <Button type="submit" name="action" value={name} size="sm" variant={main ? "default" : "outline"}>{label}</Button>
    </form>
  );
  const move = (id: string, status: Status, label: string) => button("status", label, { id, status });
  return (
    <>
      <AppHeader login={user.login} />
      <Page
        title={tr("{repository} ideas", { repository: project.repository })} back={{ href: `/projects/${project.id}`, label: tr("Back to project") }}
        intro={tr("Your app’s users suggest and vote. Nothing is shown on the board until you let it through.")}
      >
        <Tabs label={tr("From your app")} current={`/projects/${project.id}/ideas`} links={appTabs(tr, project.id)} />
        {typeof error === "string" && <Alert>{tr(error)}</Alert>}
        <Card className="space-y-2 text-sm">
          {board ? (
            <>
              <p><T k="Link to this page from your app:" /></p>
              <a className="block underline wrap-anywhere" href={board}>{board}</a>
              {button("close", tr("Turn the board off"))}
              <p className="text-muted-foreground"><T k="Turning it on again gives it a new address." /></p>
            </>
          ) : button("open", tr("Turn the board on"), {}, true)}
        </Card>
        {ideas.length === 0 && <p className="text-muted-foreground text-sm"><T k="No ideas yet." /></p>}
        {ideas.map((idea) => (
          <Card key={idea.id} className="space-y-2 text-sm">
            <p className="font-medium break-words">▲ {idea.votes} · {idea.title}</p>
            {idea.details && <p className="break-words whitespace-pre-wrap">{idea.details}</p>}
            <p className="text-muted-foreground">
              {idea.status === "new" ? <T k="Waiting for you" /> : idea.status === "open" ? <T k="On the board" /> : idea.status === "planned" ? <T k="Planned" /> : <T k="Done" />}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {idea.status === "new" && move(idea.id, "open", tr("Show on the board"))}
              {(idea.status === "open" || idea.status === "planned") && !idea.conversationId && project.kind !== "terminal" && button("plan", tr("Make a task"), { id: idea.id }, true)}
              {idea.conversationId && <a className="underline" href={`/projects/${project.id}?conversation=${idea.conversationId}`}><T k="Open the task" /></a>}
              {idea.status !== "new" && idea.status !== "done" && move(idea.id, "done", tr("Mark done"))}
              {move(idea.id, "hidden", tr("Hide"))}
            </div>
          </Card>
        ))}
      </Page>
    </>
  );
}
