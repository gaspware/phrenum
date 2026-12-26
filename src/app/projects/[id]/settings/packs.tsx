import { Card } from "@/components/page";
import { Button } from "@/components/ui/button";
import { T } from "@/lib/i18n/client";
import { getT } from "@/lib/i18n/server";
import { PACKS } from "@/lib/packs";

export async function PracticePacks({ projectId, chosen }: { projectId: string; chosen: string[] }) {
  const tr = await getT();
  return (
    <Card className="space-y-3">
      <h2 id="practice-packs" className="font-semibold"><T k="Best practice packs" /></h2>
      <p className="text-muted-foreground text-sm">
        <T k="Ready-made rules and skills for a stack. Your instructions and the repository’s conventions come first." />
      </p>
      <form method="post" action={`/api/projects/${projectId}/packs`} className="space-y-3 text-sm">
        {PACKS.map((pack) => (
          <div key={pack.id}>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="pack" value={pack.id} defaultChecked={chosen.includes(pack.id)} className="mt-1" />
              <span><span className="font-medium">{pack.name}</span>: {tr(pack.description)}</span>
            </label>
            <details className="text-muted-foreground ml-6">
              <summary className="cursor-pointer"><T k="What it adds" /></summary>
              <ul className="list-disc pl-5">
                {pack.rules.map((rule) => <li key={rule}>{rule}</li>)}
                {pack.skills.map((s) => <li key={s.name}><span className="font-mono">{s.name}</span>: {s.description}</li>)}
              </ul>
            </details>
          </div>
        ))}
        <Button type="submit"><T k="Save packs" /></Button>
      </form>
      <p className="text-sm">
        <a className="underline" href="/settings#library"><T k="Documents and links for all projects are in your library →" /></a>
      </p>
    </Card>
  );
}
