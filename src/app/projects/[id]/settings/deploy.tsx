"use client";

import { useCallback, useEffect, useState } from "react";

import { msg } from "@/lib/i18n";
import { T, useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import type { App, Deployment } from "@/lib/deploy/coolify";
import { ENVIRONMENTS, rollbackTargets, testedCommit, type Environment } from "@/lib/deploy/environments";
import { problem } from "@/lib/ui/problem";

type Running = { app: App; deployments: Deployment[] };
type State = { apps: App[]; test: Running | null; live: Running | null };
const BUSY = ["queued", "in_progress"];
const NAMES = { test: msg("Test version"), live: msg("Live version") };

/** A project's test and live applications on Coolify: deploy, promote and roll back. */
export function Deploy({ projectId, connected }: { projectId: string; connected: boolean }) {
  const tr = useT();
  const [state, setState] = useState<State | null>(null);
  const [log, setLog] = useState<{ of: Environment; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/projects/${projectId}/deploy`;

  const request = useCallback(async (address: string, init?: RequestInit) => {
    const response = await fetch(address, init).catch(() => null);
    if (!response?.ok) {
      setError(await problem(response, tr("Could not reach Coolify")));
      return null;
    }
    setError("");
    return response.json();
  }, [tr]);

  const load = useCallback(async () => {
    const next = await request(url);
    if (next) setState(next);
  }, [request, url]);

  useEffect(() => {
    if (!connected) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    void load();
  }, [connected, load]);

  const deploying = ENVIRONMENTS.some((env) => state?.[env]?.deployments.some((d) => BUSY.includes(d.status)));
  useEffect(() => {
    if (!deploying) return;
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [deploying, load]);

  async function post(body: object) {
    setBusy(true);
    const done = await request(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    if (done) {
      setLog(null);
      await load();
    }
    setBusy(false);
  }

  async function show(env: Environment, of: string) {
    const found = await request(`${url}?env=${env}&log=${encodeURIComponent(of)}`);
    if (found) setLog({ of: env, text: found.log });
  }

  function promote() {
    const sha = testedCommit(state!.test!.deployments)!.slice(0, 12);
    const branch = state!.live!.app.branch;
    if (!window.confirm(tr("Put {sha} from the test version live? The branch {branch} is moved to it if needed, and the live version is deployed.", { sha: sha, branch: branch }))) return;
    void post({ action: "promote", confirmed: true });
  }

  function rollback(env: Environment, to: Deployment) {
    if (!window.confirm(tr("Put {sha} back on this version? The code on your forge is not changed.", { sha: to.commit }))) return;
    void post({ env, action: "rollback", commit: to.sha, confirmed: true });
  }

  const environment = (env: Environment) => {
    const running = state![env];
    const other = state![env === "test" ? "live" : "test"];
    if (!running) {
      return (
        <label key={env} className="block text-sm">
          <span className="font-medium">{tr(NAMES[env])}</span>
          <select
            className="bg-background block w-full rounded-md border p-2" value="" disabled={busy}
            onChange={(e) => post({ env, app: e.target.value })}
          >
            <option value="" disabled>{tr("Choose a Coolify application")}</option>
            {state!.apps.filter((a) => a.uuid !== other?.app.uuid).map((a) => <option key={a.uuid} value={a.uuid}>{a.name} ({a.repository} {a.branch})</option>)}
          </select>
        </label>
      );
    }
    const earlier = new Map(rollbackTargets(running.deployments).map((d) => [d.id, d]));
    return (
      <div key={env} className="space-y-2">
        <h3 className="text-sm font-medium">{tr(NAMES[env])}</h3>
        <p className="text-sm">
          <T k="<0>{name}</0>: {a1}. Deploys branch <1>{branch}</1>." v={{ name: running.app.name, a1: running.app.status || tr("unknown"), branch: running.app.branch }} c={[<strong key="0" />, <code key="1" />]} />{" "}
          {running.app.url && <a className="underline" href={running.app.url} target="_blank" rel="noreferrer"><T k="Open" /></a>}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={env === "test" ? "default" : "outline"} disabled={busy || deploying} onClick={() => post({ env })}>
            {deploying ? <T k={"Deploying…"} /> : <T k={"Deploy"} />}
          </Button>
          {env === "live" && state!.test && (
            <Button type="button" disabled={busy || deploying || !testedCommit(state!.test.deployments)} onClick={promote}>
              <T k="Promote test to live" />
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => show(env, "app")}><T k="App log" /></Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => post({ env, app: null })}><T k="Change app" /></Button>
        </div>
        <ul className="divide-y text-sm">
          {running.deployments.map((d) => (
            <li key={d.id} className="flex items-center gap-2 py-1">
              <span className="grow">{d.status} <code>{d.commit}</code></span>
              {earlier.has(d.id) && (
                <Button type="button" size="sm" variant="ghost" disabled={busy || deploying} onClick={() => rollback(env, d)}><T k="Roll back" /></Button>
              )}
              <Button type="button" size="sm" variant="ghost" onClick={() => show(env, d.id)}><T k="Log" /></Button>
            </li>
          ))}
        </ul>
        {log?.of === env && <pre className="bg-muted max-h-80 overflow-auto rounded-md p-2 text-xs whitespace-pre-wrap">{log.text || <T k={"No log yet."} />}</pre>}
      </div>
    );
  };

  return (
    <section id="deploy" className="scroll-mt-4 space-y-4 rounded-lg border p-4">
      <h2 className="font-semibold"><T k="Deploy" /></h2>
      {!connected ? (
        <p className="text-muted-foreground text-sm">
          <T k="<0>Connect Coolify</0> to deploy this project from here." c={[<a key="0" className="underline" href="/settings#coolify" />]} />
        </p>
      ) : state ? (
        <>
          {ENVIRONMENTS.map(environment)}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={load}><T k="Refresh" /></Button>
            {!state.test && (
              <p className="text-muted-foreground text-xs"><T k="The test version is optional: a second Coolify application for the same repository." /></p>
            )}
          </div>
        </>
      ) : (
        !error && <p className="text-muted-foreground text-sm"><T k="Loading…" /></p>
      )}
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}{" "}
          {!state && connected && (
            <button type="button" className="underline" onClick={async () => { await post({ env: "test", app: null }); await post({ env: "live", app: null }); }}>
              <T k="Change app" />
            </button>
          )}
        </p>
      )}
    </section>
  );
}
