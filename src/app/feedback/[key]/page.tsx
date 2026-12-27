/** The public board of one app. It shows the ideas the owner has let through, and nothing else of Phrenum. */
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Alert, Card, field, Page } from "@/components/page";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { boardIdeas, findBoard } from "@/lib/feedback";
import { msg } from "@/lib/i18n";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getT())(msg("Ideas")), robots: { index: false } });

export default async function Board({ params, searchParams }: PageProps<"/feedback/[key]">) {
  const tr = await getT();
  const { key } = await params;
  const db = getDb();
  const board = await findBoard(db, key);
  if (!board) notFound();
  const [ideas, { sent, problem }] = await Promise.all([boardIdeas(db, board.id), searchParams]);
  const action = `/api/feedback/${key}`;
  // Only the board's own refusals, not whatever a link says.
  const refusals = [msg("Too many tries. Wait a while."), msg("Write your idea."), msg("The board takes no more ideas right now.")];
  return (
    <Page title={tr("Ideas for {app}", { app: board.repository.split("/").at(-1)! })} intro={tr("Suggest something, or vote for what you would like to see.")}>
      {sent && <p role="status" className="text-sm"><T k="Thank you! Your idea is shown once the owner has read it." /></p>}
      {typeof problem === "string" && (refusals as string[]).includes(problem) && <Alert>{tr(problem)}</Alert>}
      {ideas.map((idea) => (
        <Card key={idea.id} className="flex items-start gap-3 text-sm">
          <form method="post" action={action}>
            <Button type="submit" name="vote" value={idea.id} size="sm" variant="outline" disabled={idea.status === "done"} aria-label={tr("Vote for {title}", { title: idea.title })}>
              ▲ {idea.votes}
            </Button>
          </form>
          <div className="min-w-0">
            <p className="font-medium break-words">{idea.title}</p>
            {idea.details && <p className="text-muted-foreground break-words whitespace-pre-wrap">{idea.details}</p>}
            {idea.status === "planned" && <p><T k="Planned" /></p>}
            {idea.status === "done" && <p><T k="Done" /></p>}
          </div>
        </Card>
      ))}
      <Card>
        <form method="post" action={action} className="space-y-2 text-sm">
          <label className="block">
            <T k="Your idea" />
            <input name="title" required maxLength={120} className={field} />
          </label>
          <label className="block">
            <T k="More about it (optional)" />
            <textarea name="details" maxLength={2000} rows={3} className={field} />
          </label>
          <Button type="submit"><T k="Send" /></Button>
        </form>
      </Card>
    </Page>
  );
}
