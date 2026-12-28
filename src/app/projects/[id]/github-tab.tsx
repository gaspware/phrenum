"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { OPEN_SHIP } from "@/lib/files/signals";
import { msg } from "@/lib/i18n";
import { T, useT } from "@/lib/i18n/client";
import { scoped } from "@/lib/ui/scope";
import { cn } from "@/lib/utils";

import { Alerts, ChecksAndBranches, Issues, Pulls } from "./hub";
import { useForgeName } from "./forge";

const SECTIONS = [msg("Pull requests"), msg("Issues"), msg("Checks & branches"), msg("Security")] as const;

const POLL_MS = 60_000;

/** What on GitHub needs a look, for the mark on the tab; empty when nothing does. */
export function useGitHubAlert(projectId: string, scope: string) {
  const [alert, setAlert] = useState("");
  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      // A hidden page asks nothing of GitHub.
      if (!document.hidden) {
        const response = await fetch(scoped(`/api/projects/${projectId}/hub?view=badge`, scope)).catch(() => null);
        const found = response?.ok ? await response.json().catch(() => null) : null;
        if (!closed && found) setAlert(found.alert);
      }
      if (!closed) timer = setTimeout(poll, POLL_MS);
    }
    timer = setTimeout(poll, 3_000);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [projectId, scope]);
  return alert;
}

export function GitHubTab({ projectId, scope, active }: { projectId: string; scope: string; active: boolean }) {
  const tr = useT();
  const forge = useForgeName();
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("Pull requests");
  return (
    <div className="space-y-3">
      <nav aria-label={tr("{forge} sections", { forge: forge })} className="flex gap-1 overflow-x-auto">
        {SECTIONS.filter((name) => name !== "Security" || forge === "GitHub").map((name) => (
          <button
            key={name} type="button" aria-current={section === name || undefined} onClick={() => setSection(name)}
            className={cn("aria-current:bg-secondary min-h-9 shrink-0 rounded-full border px-3 text-sm aria-current:font-medium")}
          >
            {tr(name)}
          </button>
        ))}
      </nav>
      {active && (
        <div className="mx-auto w-full max-w-3xl">
          {section === "Pull requests" && (
            <div className="space-y-2">
              <Button type="button" size="sm" onClick={() => window.dispatchEvent(new Event(OPEN_SHIP))}><T k="New pull request" /></Button>
              <Pulls projectId={projectId} scope={scope} />
            </div>
          )}
          {section === "Security" && <Alerts projectId={projectId} scope={scope} />}
          {section === "Issues" && <Issues projectId={projectId} scope={scope} />}
          {section === "Checks & branches" && <ChecksAndBranches projectId={projectId} scope={scope} />}
        </div>
      )}
    </div>
  );
}
