"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { T, useT } from "@/lib/i18n/client";
import type { IosMode, IosState } from "@/lib/ios/builds";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

/** iPhone builds, in the Outputs tab. Only the owner of a GitHub project gets an answer. */
export function IosBuilds({ projectId, scope, active }: { projectId: string; scope: string; active: boolean }) {
  const tr = useT();
  const url = scoped(`/api/projects/${projectId}/ios`, scope);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<IosState>();
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [again, setAgain] = useState(0);

  useEffect(() => {
    if (!active || !open) return;
    let stale = false;
    void (async () => {
      const response = await fetch(url).catch(() => null);
      const next = response?.ok ? ((await response.json()) as IosState) : null;
      const failed = next || response?.status === 404 ? "" : await problem(response, tr("Could not do that"));
      if (stale) return;
      setHidden(response?.status === 404);
      setError(failed);
      if (next) setState(next);
    })();
    return () => {
      stale = true;
    };
  }, [active, open, url, again, tr]);

  async function start(mode: IosMode) {
    setBusy(true);
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode }),
    }).catch(() => null);
    setError(response?.ok ? "" : await problem(response, tr("Could not do that")));
    setBusy(false);
    // GitHub takes a moment to list the new run.
    if (response?.ok) setTimeout(() => setAgain((n) => n + 1), 4000);
  }

  if (hidden) return null;
  const link = "underline";
  return (
    <details className="bg-card rounded-lg border p-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-medium"><T k="iPhone app" /></summary>
      <div className="mt-2 space-y-2">
        <p className="text-muted-foreground">
          <T k="Builds on GitHub's Mac machines, from what is published there. GitHub counts those minutes against your plan." />
        </p>
        {state && !state.ready && (
          <div className="flex flex-wrap items-center gap-3">
            <span><T k="First, add the workflow file to your repository. Lungful is not allowed to." /></span>
            <a className={link} href={state.addUrl} target="_blank" rel="noreferrer"><T k="Add it on GitHub" /></a>
            <Button type="button" size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(state.workflow)}>
              <T k="Copy the file" />
            </Button>
          </div>
        )}
        {state && !state.head && <p className="text-muted-foreground"><T k="This branch is not on GitHub yet. Publish it first." /></p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={busy || !state?.ready} onClick={() => void start("simulator")}>
            <T k="Test build" />
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy || !state?.ready} onClick={() => void start("testflight")}>
            <T k="Send to TestFlight" />
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAgain(again + 1)}><T k="Refresh" /></Button>
        </div>
        <details>
          <summary className="cursor-pointer"><T k="What TestFlight needs" /></summary>
          <div className="text-muted-foreground mt-1 space-y-1">
            <p><T k="An Apple developer account, an app with your bundle ID in App Store Connect, and an App Store Connect API key with the Admin role." /></p>
            <p>
              <T k="Add APPLE_TEAM_ID, ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_P8 as secrets on GitHub. Lungful never sees them." />{" "}
              {state && <a className={link} href={state.secretsUrl} target="_blank" rel="noreferrer"><T k="Open the secrets" /></a>}
            </p>
          </div>
        </details>
        {error && <p role="alert" className="text-destructive">{tr(error)}</p>}
        {!!state?.runs.length && (
          <ul className="divide-y">
            {state.runs.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <a className={`min-w-0 flex-1 ${link}`} href={run.url} target="_blank" rel="noreferrer">
                  {run.mode === "testflight" ? "TestFlight" : <T k="Test build" />} {run.sha.slice(0, 7)}
                </a>
                <span className={run.status === "failed" ? "text-destructive" : "text-muted-foreground"}>
                  {run.status === "running" ? <T k="Running" /> : run.status === "passed" ? <T k="Passed" /> : <T k="Failed" />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
