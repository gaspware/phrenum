import { notFound, redirect } from "next/navigation";

import { AppHeader } from "@/components/app-header";
import { appTabs, Card, Page, Tabs } from "@/components/page";
import { getDb } from "@/db";
import { findOwnProject } from "@/lib/agents/project";
import { getCurrentUser } from "@/lib/auth/current-user";
import { appUrl } from "@/lib/config";
import { msg } from "@/lib/i18n";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { DAYS, readInsights } from "@/lib/insights";
import { listKeys } from "@/lib/reports";

export const dynamic = "force-dynamic";
export const generateMetadata = async () => ({ title: (await getT())(msg("Visitors")) });

export default async function Visitors({ params }: PageProps<"/projects/[id]/visitors">) {
  const tr = await getT();
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const db = getDb();
  const project = await findOwnProject(db, (await params).id, user.id);
  if (!project) notFound();
  const [seen, keys] = await Promise.all([readInsights(db, project.id), listKeys(db, project.id)]);
  const most = Math.max(1, ...seen.days.map(([, views]) => views));
  const names: Record<string, string> = { phone: tr("Phone"), tablet: tr("Tablet"), computer: tr("Computer"), "(other)": tr("Other") };
  const list = (title: string, rows: [string, number][], empty = "") => (
    <Card className="space-y-1 text-sm">
      <h2 className="font-semibold">{title}</h2>
      {rows.map(([value, count]) => (
        <p key={value} className="flex justify-between gap-3">
          <span className="min-w-0 break-all">{names[value] ?? (value || empty)}</span>
          <span className="tabular-nums">{count}</span>
        </p>
      ))}
    </Card>
  );
  return (
    <>
      <AppHeader login={user.login} />
      <Page
        title={tr("{repository} visitors", { repository: project.repository })} back={{ href: `/projects/${project.id}`, label: tr("Back to project") }}
        intro={tr("Daily counts only. No cookies, and nothing is kept about a single visitor.")}
      >
        <Tabs label={tr("From your app")} current={`/projects/${project.id}/visitors`} links={appTabs(tr, project.id)} />
        <p className="text-sm"><T k="Last {days} days: {visits} visits, {views} page views." v={{ days: DAYS, visits: seen.visits, views: seen.views }} /></p>
        {seen.suggestions.map((text) => <Card key={text} className="text-sm"><T k={text} /></Card>)}
        {seen.views > 0 && (
          <>
            <Card>
              <div className="flex h-24 items-end gap-px" role="img" aria-label={tr("Page views per day")}>
                {seen.days.map(([day, views]) => (
                  <div key={day} title={`${day}: ${views}`} className="bg-primary min-h-px flex-1 rounded-t-sm" style={{ height: `${(views / most) * 100}%` }} />
                ))}
              </div>
            </Card>
            {list(tr("Pages"), seen.pages)}
            {list(tr("Where visits come from"), seen.sources, tr("Direct or unknown"))}
            {list(tr("Devices"), seen.devices)}
          </>
        )}
        <Card className="space-y-2 text-sm">
          <h2 className="font-semibold"><T k="Count visitors" /></h2>
          {keys.length === 0 && <p><T k="Create a key for the app under Reports first." /></p>}
          {keys.map((k) => (
            <div key={k.id}>
              <p>{k.name}</p>
              <pre className="bg-muted rounded-md p-2 text-xs break-all whitespace-pre-wrap">{`<script src="${appUrl("/api/report").href}/widget.js" data-key="${k.key}" data-visits></script>`}</pre>
            </div>
          ))}
          {keys.length > 0 && <p className="text-muted-foreground"><T k="It also sends errors, as the script under Reports does. One tag with both settings is enough." /></p>}
        </Card>
      </Page>
    </>
  );
}
