import { PinOff } from "lucide-react";

import { Card } from "@/components/page";
import { Button } from "@/components/ui/button";
import type { listPinned } from "@/lib/home";
import { getT } from "@/lib/i18n/server";

/** The tasks and apps pinned to the home screen. Pinned projects lead the list below it. */
export async function Pinned({ tasks, apps }: Awaited<ReturnType<typeof listPinned>>) {
  if (!tasks.length && !apps.length) return null;
  const tr = await getT();
  const items = [
    ...tasks.map((t) => ({
      pin: `task:${t.id}`, href: `/projects/${t.projectId}?conversation=${t.id}`, name: t.title,
      detail: t.running ? `${t.repository} · ${tr("Running")}` : t.repository, external: false,
    })),
    ...apps.map((a) => ({
      pin: `app:${a.projectId}`, href: a.url, name: a.project.repository,
      detail: !a.lastCheckedAt ? tr("Not checked yet") : a.down ? tr("Down") : a.failures ? tr("Failing") : tr("Up"), external: true,
    })),
  ];
  return (
    <section aria-label={tr("Pinned")}>
      <h2 className="mb-2 font-semibold">{tr("Pinned")}</h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {items.map((item) => (
          <li key={item.pin}>
            <Card className="hover:border-primary/50 relative flex h-full items-start gap-1 p-3 sm:p-3">
              <div className="min-w-0 grow">
                <a
                  className="block text-sm font-medium wrap-anywhere after:absolute after:inset-0 after:rounded-xl" href={item.href}
                  {...(item.external && { target: "_blank", rel: "noopener noreferrer" })}
                >
                  {item.name}
                </a>
                <p className="text-muted-foreground text-xs wrap-anywhere">{item.detail}</p>
              </div>
              <form method="post" action="/api/home" className="relative -mt-1 -mr-1">
                <input type="hidden" name="pin" value={item.pin} />
                <input type="hidden" name="pinned" value="0" />
                <Button type="submit" size="icon" variant="ghost" className="text-muted-foreground size-7" aria-label={`${tr("Unpin")} ${item.name}`} title={tr("Unpin")}>
                  <PinOff aria-hidden />
                </Button>
              </form>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
