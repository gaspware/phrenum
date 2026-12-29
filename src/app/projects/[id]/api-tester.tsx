"use client";

/** The app's endpoints: try them, and keep the ones that matter as tests. */
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import type { Answer } from "@/lib/api-tester";
import { METHODS, RUNNER, RUNNER_FILE, TESTS_FILE, type ApiTest, type Method, type Route } from "@/lib/api-tester/rules";
import { T, useT } from "@/lib/i18n/client";
import { writeFiles } from "@/lib/ui/hand";
import { problem } from "@/lib/ui/problem";
import { scoped } from "@/lib/ui/scope";

const field = "bg-background border-input min-w-0 rounded-md border p-1.5 text-sm";

const headersOf = (text: string) => Object.fromEntries(text.split("\n").flatMap((line) => {
  const at = line.indexOf(":");
  return at > 0 ? [[line.slice(0, at).trim(), line.slice(at + 1).trim()]] : [];
}));

export function ApiTester({ projectId, scope, active }: { projectId: string; scope: string; active: boolean }) {
  const tr = useT();
  const url = scoped(`/api/projects/${projectId}/api-tests`, scope);
  const [routes, setRoutes] = useState<Route[]>();
  const [tests, setTests] = useState<ApiTest[]>([]);
  const [results, setResults] = useState<Record<number, number>>({});
  const [method, setMethod] = useState<Method>("GET");
  const [path, setPath] = useState("/");
  const [headers, setHeaders] = useState("");
  const [body, setBody] = useState("");
  const [answer, setAnswer] = useState<Answer>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const read = useCallback(async () => {
    setError("");
    const file = await fetch(scoped(`/api/projects/${projectId}/file?path=${encodeURIComponent(TESTS_FILE)}`, scope)).catch(() => null);
    const content = file?.ok ? ((await file.json()) as { content?: string }).content : undefined;
    try {
      const saved: unknown = JSON.parse(content ?? "[]");
      if (Array.isArray(saved)) setTests((saved as ApiTest[]).filter((t) => t?.path && t.expect));
    } catch {
      setError(tr("{file} could not be read.", { file: TESTS_FILE }));
    }
    const response = await fetch(url).catch(() => null);
    if (response?.ok) setRoutes((await response.json()) as Route[]);
    else { setRoutes([]); setError(await problem(response, tr("Could not read the files"))); }
  }, [projectId, scope, url, tr]);

  useEffect(() => {
    if (active && !routes) void Promise.resolve().then(read);
  }, [active, routes, read]);

  async function call(request: { method: Method; path: string; headers: Record<string, string>; body: string }) {
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request),
    }).catch(() => null);
    if (response?.ok) return (await response.json()) as Answer;
    setError(await problem(response, tr("Could not do that")));
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setError("");
    setAnswer(undefined);
    setBusy(true);
    setAnswer(await call({ method, path, headers: headersOf(headers), body }));
    setBusy(false);
  }

  async function keep(next: ApiTest[]) {
    setError("");
    const failed = await writeFiles(projectId, scope, [
      { path: TESTS_FILE, content: `${JSON.stringify(next, null, 2)}\n` }, { path: RUNNER_FILE, content: RUNNER },
    ]);
    if (failed) return setError(failed);
    setTests(next);
    setResults({});
  }

  async function runAll() {
    setError("");
    setResults({});
    setBusy(true);
    for (const [i, test] of tests.entries()) {
      const found = await call(test);
      if (!found) break;
      setResults((all) => ({ ...all, [i]: found.status }));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4 text-sm">
      {error && <p role="alert" className="text-destructive whitespace-pre-wrap">{tr(error)}</p>}
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold"><T k="Endpoints" /></h2>
          <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => void read()}><T k="Refresh" /></Button>
        </div>
        {!routes ? <p className="text-muted-foreground"><T k="Loading…" /></p>
          : !routes.length ? <p className="text-muted-foreground"><T k="No endpoints found in the code. You can still type a path below." /></p>
            : (
              <ul className="bg-card max-h-56 divide-y overflow-auto rounded-lg border font-mono text-xs">
                {routes.map((r) => (
                  <li key={`${r.method} ${r.path}`}>
                    <button type="button" title={r.file} className="hover:bg-muted flex w-full gap-2 px-2 py-1 text-left" onClick={() => { setMethod(r.method); setPath(r.path); setAnswer(undefined); }}>
                      <b className="w-14">{r.method}</b><span className="truncate">{r.path}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
      </section>
      <form className="space-y-2" onSubmit={send}>
        <div className="flex gap-2">
          <select aria-label={tr("Method")} className={field} value={method} onChange={(e) => setMethod(e.target.value as Method)}>
            {METHODS.map((m) => <option key={m}>{m}</option>)}
          </select>
          <input aria-label={tr("Path")} className={`${field} flex-1 font-mono`} value={path} required pattern="/.*" onChange={(e) => setPath(e.target.value)} />
          <Button type="submit" size="sm" disabled={busy}><T k="Send" /></Button>
        </div>
        <textarea aria-label={tr("Headers")} placeholder={tr("Headers, one per line: Name: value")} rows={2} value={headers} onChange={(e) => setHeaders(e.target.value)} className={`${field} block w-full font-mono text-xs`} />
        {method !== "GET" && <textarea aria-label={tr("Body")} placeholder={tr("Body")} rows={3} value={body} onChange={(e) => setBody(e.target.value)} className={`${field} block w-full font-mono text-xs`} />}
      </form>
      {answer && (
        <div className="space-y-2">
          <p><b>{answer.status}</b>{` · ${answer.ms} ms · ${answer.type}`}</p>
          <pre className="bg-card max-h-64 overflow-auto rounded-lg border p-2 font-mono text-xs whitespace-pre-wrap">{answer.body}</pre>
          <Button type="button" size="sm" variant="outline" onClick={() => void keep([...tests, {
            name: `${method} ${path}`, method, path, headers: headersOf(headers), body, expect: { status: answer.status },
          }])}><T k="Save as a test" /></Button>
          <p className="text-muted-foreground text-xs"><T k="Headers are saved in the file too: leave out real keys." /></p>
        </div>
      )}
      {tests.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold"><T k="Saved tests" /></h2>
            <Button type="button" size="sm" className="ml-auto" disabled={busy} onClick={() => void runAll()}><T k="Run all" /></Button>
          </div>
          <ul className="bg-card divide-y rounded-lg border">
            {tests.map((test, i) => (
              <li key={i} className="flex items-center gap-2 px-2 py-1">
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{test.name}</span>
                {results[i] !== undefined && (results[i] === test.expect.status
                  ? <span><T k="Passed" /></span>
                  : <span className="text-destructive"><T k="Got {got}, expected {expected}" v={{ got: results[i], expected: test.expect.status }} /></span>)}
                <button type="button" className="text-destructive underline" onClick={() => void keep(tests.filter((_, n) => n !== i))}><T k="Remove" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
