"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { Check } from "lucide-react";

import { T, useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { ASK_AI, FILES_CHANGED, OPEN_CONVERSATION } from "@/lib/files/signals";
import { problem } from "@/lib/ui/problem";
import { overall, type Pull } from "@/lib/ui/hub";
import { nextStep, STEPS, type Status } from "@/lib/ui/publish";
import { opensPull, shipWork, type Text } from "@/lib/ui/ship-work";
import { inRepo, scoped } from "@/lib/ui/scope";

import { useForgeName } from "./forge";
import { BranchName, CheckIcon, FilePath, StateBadge, pullState } from "./git-ui";
import { CORRECTION_EVENT } from "./rule-suggestion";
import { RepoPicker } from "./repo-picker";
import { cn } from "@/lib/utils";

type OpenIssue = { number: number; title: string; isPull: boolean };

type Props = { projectId: string; scope: string; active: boolean; ready: boolean; vibe: boolean };

const field = "bg-background w-full rounded-md border p-2 text-sm";

/** Without a checkout (`ready` false), only starting from an issue is offered. */
export function Publish(props: Props) {
  const [repo, setRepo] = useState("");
  return (
    <div className="space-y-3">
      <div className="mx-auto w-full max-w-2xl empty:hidden">
        <RepoPicker projectId={props.projectId} value={repo} onChange={setRepo} />
      </div>
      <RepositoryPublish key={repo} {...props} repo={repo} />
    </div>
  );
}

function RepositoryPublish({ projectId, scope, active, ready, vibe, repo }: Props & { repo: string }) {
  const tr = useT();
  const forge = useForgeName();
  const [status, setStatus] = useState<Status>();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; failed?: boolean }>();
  /** The action under way, in words; empty when none. */
  const [doing, setDoing] = useState("");
  const [number, setNumber] = useState("");
  const [plan, setPlan] = useState(false);
  const [issues, setIssues] = useState<OpenIssue[]>();
  const busy = doing !== "";
  /** The picked target branch; empty follows the open pull request, else the project's base. */
  const [target, setTarget] = useState("");
  const [branches, setBranches] = useState<string[]>();
  const [pull, setPull] = useState<Pull>();
  // Checks and merging are read for the main repository only; others are merged on the forge.
  const openNumber = !repo && status?.pullRequest?.state === "open" ? status.pullRequest.number : undefined;

  // Checks and mergeability change on GitHub, so they are asked again while something is under way.
  const loadPull = useCallback(async (number: number) => {
    const response = await fetch(`/api/projects/${projectId}/hub?view=pull&number=${number}`).catch(() => null);
    if (response?.ok) setPull(await response.json());
  }, [projectId]);
  const waiting = pull && (pull.mergeable === null || overall(pull.checks) === "running");
  useEffect(() => {
    if (!active || !openNumber) return;
    const first = setTimeout(() => void loadPull(openNumber), 0);
    const again = waiting ? setInterval(() => void loadPull(openNumber), 15_000) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(again);
    };
  }, [active, openNumber, waiting, loadPull, status?.head]);
  const current = pull && pull.number === openNumber && pull.sha === status?.head ? pull : undefined;

  const fail = useCallback((text: string) => setNotice({ text, failed: true }), []);

  const request = useCallback(async <T,>(path: "github" | "changes" | "quality", method: string, payload: object): Promise<T | null> => {
    const response = await fetch(inRepo(scoped(`/api/projects/${projectId}/${path}`, scope), repo), {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    }).catch(() => null);
    if (response?.ok) return response.status === 204 ? ({} as T) : response.json();
    fail(await problem(response, tr("Request failed")));
    return null;
  }, [projectId, scope, repo, fail, tr]);

  const github = <T,>(payload: object) =>
    request<T>("github", "POST", { base: target || status?.baseBranch, ...payload });

  const load = useCallback(async (fetchBase = false) => {
    const latest = await request<Status>("github", "POST", { action: "status", fetch: fetchBase, base: target || undefined });
    if (latest) setStatus(latest);
    return latest;
  }, [request, target]);

  // Loads each time the tab is opened, then follows runs, saves, commits and work done on GitHub.
  useEffect(() => {
    if (!active || !ready) return;
    let timer = setTimeout(() => void load(true), 0);
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 2000);
    };
    window.addEventListener(FILES_CHANGED, changed);
    window.addEventListener("focus", changed);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(FILES_CHANGED, changed);
      window.removeEventListener("focus", changed);
    };
  }, [active, ready, load]);

  // Only a convenience: the number can always be typed.
  useEffect(() => {
    if (!active || vibe || repo) return;
    void fetch(scoped(`/api/projects/${projectId}/github`, scope), {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "issues" }),
    }).then(async (response) => response.ok && setIssues(await response.json())).catch(() => {});
  }, [active, vibe, repo, projectId, scope]);

  async function act(label: string, action: () => Promise<void>) {
    setDoing(label);
    setNotice(undefined);
    await action();
    setDoing("");
  }

  const picked = status?.files.filter((file) => !skipped.has(file.path)) ?? [];
  const next = status && nextStep(status, current && {
    checks: overall(current.checks), mergeable: current.mergeable, blocked: current.blocked,
  }, forge);
  const opensPullRequest = !!status && opensPull(status) &&
    (next?.action === "ship" || next?.action === "push" || next?.action === "open");
  const wantsText = opensPullRequest || next?.action === "ship" || next?.action === "finish";

  const picking = opensPullRequest && ready;
  useEffect(() => {
    if (!active || !picking || branches) return;
    void fetch(inRepo(scoped(`/api/projects/${projectId}/github`, scope), repo), {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "branches" }),
    }).then(async (response) => response.ok && setBranches(await response.json())).catch(() => {});
  }, [active, picking, branches, projectId, scope, repo]);

  const suggest = () => act(tr("Writing the description…"), async () => {
    const written = await github<Text>({ action: "suggest" });
    if (!written) return;
    setTitle(written.title);
    setBody(written.body);
  });

  /** Runs the project's checks, when it has any, and writes them into the description. */
  async function check(number: number, done = "") {
    setDoing(tr("Running quality checks…"));
    const made = await request<{ text?: string }>("quality", "POST", { number });
    if (!made) return;
    const none = done || tr("No checks are turned on. Choose them in the project settings.");
    setNotice({ text: made.text ? tr("{done} The check results are in the pull request description.", { done: done }).trim() : none });
    if (made.text) await loadPull(number);
  }

  async function ship() {
    await act(tr("Working…"), async () => {
      const paths = picked.length === status!.files.length ? undefined : picked.map((file) => file.path);
      const done = opensPullRequest ? tr("Done. The pull request is open.") : tr("Pushed.");
      const shipped = await shipWork({
        status: status!, text: { title, body }, paths,
        call: (path, payload) => request(path, "POST", payload),
        onStep: (step) => setDoing(tr(step)),
        // A commit ends what can be undone.
        onCommit: () => {
          setSkipped(new Set());
          window.dispatchEvent(new Event(FILES_CHANGED));
        },
      });
      if (!shipped) return void (await load());
      setTitle("");
      setBody("");
      const latest = await load();
      setNotice({ text: done });
      window.dispatchEvent(new Event(FILES_CHANGED));
      if (!repo && latest?.pullRequest?.state === "open") await check(latest.pullRequest.number, done);
    });
  }

  const separate = () => act(tr("Moving your changes…"), async () => {
    const moved = await github<{ branch: string }>({ action: "separate" });
    if (!moved) return;
    setTarget("");
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
    setNotice({ text: tr("Your changes are now on {branch}. Open its pull request below.", { branch: moved.branch }) });
  });

  const move = () => act(tr("Moving your changes…"), async () => {
    if (!(await github({ action: "move" }))) return;
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
  });

  const getTheirs = () => act(tr("Updating…"), async () => {
    const result = await github<{ conflicts: boolean }>({ action: "pull" });
    if (!result) return;
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
    setNotice(result.conflicts
      ? { text: tr("Updated, but your uncommitted changes conflict. Ask an agent to resolve them."), failed: true }
      : { text: tr("Updated.") });
  });

  const finish = () => act(tr("Finishing the merge…"), async () => {
    const message = title.trim() || tr("Merge {baseBranch}", { baseBranch: status!.baseBranch });
    if (!(await request("changes", "POST", { message }))) return;
    setTitle("");
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
  });

  const fresh = async () => {
    const base = status!.baseBranch;
    if (!window.confirm(tr("Move this task's branch to the latest {base} and delete the merged branch on {forge}?", { base: base, forge: forge }))) return;
    await act(tr("Starting fresh…"), async () => {
      if (!(await github({ action: "fresh", confirmed: true }))) return;
      window.dispatchEvent(new Event(FILES_CHANGED));
      await load();
      setNotice({ text: tr("Your branch now matches {base}.", { base: base }) });
    });
  };

  const update = () => act(tr("Updating…"), async () => {
    // Ask again: the tree may have changed since the panel loaded.
    const latest = await load(true);
    if (!latest) return;
    const dirty = latest.files.length > 0;
    if (dirty && !window.confirm(tr("There are uncommitted changes. Update anyway?"))) return;
    const result = await github<{ conflicts: boolean }>({ action: "update", confirmed: dirty });
    if (!result) return;
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
    setNotice(result.conflicts
      ? { text: tr("Updated, but your uncommitted changes conflict. Ask an agent to resolve them."), failed: true }
      : { text: tr("Updated.") });
  });

  const ask = (files: string[], base: string) => window.dispatchEvent(new CustomEvent(ASK_AI, {
    detail: tr("Resolve the merge conflicts with {base} in these files, keeping what both sides meant to do. ", { base: base }) +
      tr("Remove every conflict marker. Do not commit.\n\n{a0}", { a0: files.map((file) => `- ${file}`).join("\n") }),
  }));

  const resolve = () => act(tr("Merging…"), async () => {
    const result = await github<{ files?: string[] }>({ action: "update", keepConflicts: true });
    if (!result) return;
    window.dispatchEvent(new Event(FILES_CHANGED));
    await load();
    if (result.files) ask(result.files, status!.baseBranch);
  });

  const discard = async (path: string) => {
    if (!window.confirm(tr("Discard the changes to {path}? This cannot be undone.", { path: path }))) return;
    await act(tr("Discarding…"), async () => {
      if (!(await request("changes", "DELETE", { paths: [path] }))) return;
      window.dispatchEvent(new Event(CORRECTION_EVENT));
      window.dispatchEvent(new Event(FILES_CHANGED));
      await load();
    });
  };

  const toggle = (path: string) => setSkipped((before) => {
    const after = new Set(before);
    if (!after.delete(path)) after.add(path);
    return after;
  });

  const startIssue = (event: FormEvent) => {
    event.preventDefault();
    void act(tr("Starting…"), async () => {
      const conversation = await github<{ id: string; title: string }>({ action: "start", number: Number(number), plan });
      if (!conversation) return;
      setNumber("");
      window.dispatchEvent(new CustomEvent(OPEN_CONVERSATION, { detail: conversation }));
    });
  };

  const merge = async () => {
    if (!current || !window.confirm(tr("Merge #{number} into {base}?", { number: current.number, base: current.base }))) return;
    await act(tr("Merging…"), async () => {
      const response = await fetch(`/api/projects/${projectId}/hub`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "merge", number: current.number, sha: current.sha, method: current.methods[0], confirmed: true }),
      }).catch(() => null);
      if (!response?.ok) return fail(await problem(response, tr("Could not merge")));
      await load(true);
    });
  };

  const fixChecks = () => {
    const failed = current?.checks.filter((c) => c.state === "failed").map((c) => c.name).join(", ");
    window.dispatchEvent(new CustomEvent(ASK_AI, { detail: tr("Fix the failing CI checks on this branch: {failed}.", { failed: failed }) }));
  };

  const primary = () => {
    if (next?.action === "merge") return void merge();
    if (next?.action === "finish") return void finish();
    if (next?.action === "fresh") return void fresh();
    if (next?.action === "move") return void move();
    if (next?.action === "pull") return void getTheirs();
    if (next?.action === "ship" || next?.action === "push" || next?.action === "open") void ship();
  };

  const conflicted = status?.files.filter((file) => file.status === "conflict") ?? [];
  const pullRequest = status?.pullRequest;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3">
      {vibe && !ready && <p className="text-muted-foreground text-sm"><T k="Send a message first. Then you can publish what it changes." /></p>}
      {ready && !status && !notice && <p className="text-muted-foreground text-sm"><T k="Checking where your work is…" /></p>}
      {status && next && (
        <>
          <ol aria-label={tr("Progress")} className="flex text-xs">
            {STEPS.map((name, i) => (
              <li
                key={name} aria-current={i === next.step ? "step" : undefined}
                className={cn(
                  "text-muted-foreground relative flex min-w-0 flex-1 flex-col items-center gap-1 text-center",
                  // The line from the step before, which ends short of both dots.
                  i > 0 && "before:bg-border before:absolute before:top-3 before:right-[calc(50%+1rem)] before:left-[calc(-50%+1rem)] before:h-0.5",
                  i > 0 && i <= next.step && "before:bg-primary",
                  i === next.step && "text-foreground font-semibold",
                )}
              >
                <span aria-hidden className={cn(
                  "bg-background flex size-6 items-center justify-center rounded-full border-2",
                  i < next.step && "bg-primary border-primary text-primary-foreground",
                  i === next.step && "border-primary text-primary",
                )}>
                  {i < next.step ? <Check className="size-3.5" /> : i + 1}
                </span>
                {name}
              </li>
            ))}
          </ol>
          <section aria-label={tr("Next step")} className={cn("bg-card space-y-2 rounded-lg border border-l-4 p-3", next.action === "merge" ? "border-l-green-600" : next.action === "pull" || next.action === "move" || next.action === "finish" || (!next.action && next.step >= 0) ? "border-l-warning" : "border-l-primary")}>
            <h2 className="font-semibold">{next.headline}</h2>
            <p className="text-muted-foreground text-sm">{next.detail}</p>
            <p className="flex flex-wrap items-center gap-2">
              <BranchName name={status.branch} /><span aria-hidden className="text-muted-foreground">→</span><BranchName name={status.baseBranch} />
              {pullRequest && <StateBadge state={pullState(pullRequest)} />}
              {current && overall(current.checks) && <CheckIcon state={overall(current.checks)} />}
            </p>
            {wantsText && (
              <div className="space-y-2">
                <input
                  aria-label={tr("Title")} maxLength={256} value={title} onChange={(e) => setTitle(e.target.value)} className={field}
                  placeholder={next.action === "finish" ? tr("Merge {baseBranch}", { baseBranch: status.baseBranch }) : tr("Title (leave empty and it is written for you)")}
                />
                {opensPullRequest && branches && (
                  <label className="flex items-center gap-2 text-sm">
                    <span className="shrink-0"><T k="Into branch" /></span>
                    <select value={target || status.baseBranch} disabled={busy} onChange={(e) => setTarget(e.target.value)} className={cn(field, "min-w-0")}>
                      {[...new Set([status.baseBranch, ...branches])].filter((name) => name !== status.branch).map((name) => (
                        <option key={name}>{name}</option>
                      ))}
                    </select>
                  </label>
                )}
                {next.action !== "finish" && (
                  <>
                    <textarea
                      aria-label={tr("Description")} placeholder={tr("Description (optional)")} rows={3}
                      value={body} onChange={(e) => setBody(e.target.value)} className={field}
                    />
                    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void suggest()}>
                      <T k="Write it for me" />
                    </Button>
                  </>
                )}
              </div>
            )}
            {current && overall(current.checks) === "failed" && !status.files.length && (
              <Button type="button" onClick={fixChecks}><T k="Fix with agent" /></Button>
            )}
            {conflicted.length > 0 && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => ask(conflicted.map((f) => f.path), status.baseBranch)}>
                <T k="Let an agent resolve" />
              </Button>
            )}
            {/* Stays in reach on a phone, however long the panel is. */}
            <div className="max-lg:bg-card flex flex-wrap items-center gap-3 max-lg:sticky max-lg:bottom-0 max-lg:py-2">
              {next.action && next.action !== "view" && (
                <Button
                  type="button" className="max-lg:w-full" onClick={primary}
                  disabled={busy || (next.action === "ship" && !picked.length)}
                >
                  {doing || next.label}
                </Button>
              )}
              {!next.action && doing && <p className="text-sm">{doing}</p>}
              {!repo && pullRequest?.state === "open" && status.files.length > 0 && !status.merging && (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void separate()}>
                  <T k="Put these in a separate pull request" />
                </Button>
              )}
              {pullRequest && (
                <Button asChild variant={next.action === "view" ? "default" : "link"} className={next.action === "view" ? "max-lg:w-full" : undefined}>
                  <a href={pullRequest.url} target="_blank" rel="noreferrer">
                    {next.action === "view" ? next.label : tr("Pull request #{number} ({state})", { number: pullRequest.number, state: pullRequest.state })}
                  </a>
                </Button>
              )}
            </div>
          </section>
          {notice && (
            <p role="status" className={cn("text-sm whitespace-pre-wrap", notice.failed && "text-destructive")}>{notice.text}</p>
          )}
          {openNumber && !vibe && (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void act(tr("Running quality checks…"), () => check(openNumber))}>
              <T k="Run quality checks" />
            </Button>
          )}
          {status.behind > 0 && !status.merging && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
              <span className="grow">
                <T k="{baseBranch} has {behind} newer {a2}." v={{ baseBranch: status.baseBranch, behind: status.behind, a2: status.behind === 1 ? tr("commit") : tr("commits") }} />
              </span>
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void update()}><T k="Update" /></Button>
              {!status.files.length && status.ahead > 0 && (
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void resolve()}>
                  <T k="Update and resolve conflicts" />
                </Button>
              )}
            </div>
          )}
          {status.files.length > 0 && (
            <section aria-label={tr("Changed files")} className="space-y-1">
              <h3 className="text-sm font-semibold"><T k="Changed files" /></h3>
              <ul className="rounded-lg border">
                {status.files.map((file) => (
                  <li key={file.path} className="flex items-center gap-2 border-b px-3 py-1 text-sm last:border-b-0">
                    <label className="flex min-w-0 grow items-center gap-2 py-1">
                      <input
                        type="checkbox" checked={status.merging || !skipped.has(file.path)}
                        disabled={status.merging || busy} onChange={() => toggle(file.path)}
                      />
                      <FilePath path={file.path} status={file.status} />
                    </label>
                    {!vibe && !status.merging && (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void discard(file.path)}>
                        <T k="Discard" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {!vibe && <p className="text-muted-foreground text-xs"><T k="The Changes tab shows the lines." /></p>}
            </section>
          )}
          {!vibe && status.commits.length > 0 && (
            <section aria-label={tr("Commits")} className="space-y-1">
              <h3 className="text-sm font-semibold"><T k="Commits on this branch" /></h3>
              <ul className="rounded-lg border">
                {status.commits.map((commit) => (
                  <li key={commit.sha} className="flex items-baseline gap-2 border-b px-3 py-1 text-sm last:border-b-0">
                    <span aria-hidden className={cn("size-2 shrink-0 self-center rounded-full border-2", commit.pushed ? "bg-primary border-primary" : "border-warning")} />
                    <code className="text-muted-foreground text-xs">{commit.sha}</code>
                    <span className="min-w-0 grow break-words">{commit.subject}</span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {commit.pushed ? new Date(commit.date).toLocaleDateString() : <T k={"not pushed"} />}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {!status && notice && <p role="status" className="text-sm whitespace-pre-wrap">{notice.text}</p>}
      {ready && !status && notice && (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void act(tr("Checking…"), async () => void (await load(true)))}>
          <T k="Try again" />
        </Button>
      )}
      {!vibe && !repo && (
        <details open={!ready} className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold"><T k="Work on an issue or pull request" /></summary>
          <form onSubmit={startIssue} className="flex flex-wrap items-center gap-2 pt-2">
            {issues && issues.length > 0 && (
              <select
                aria-label={tr("Open issues and pull requests")} value={issues.some((i) => String(i.number) === number) ? number : ""}
                onChange={(e) => setNumber(e.target.value)} className={cn(field, "min-w-0")}
              >
                <option value="" disabled>{tr("Choose an open issue or pull request")}</option>
                {issues.map((issue) => (
                  <option key={issue.number} value={issue.number}>
                    #{issue.number} {issue.isPull ? <T k={"(PR) "} /> : ""}{issue.title}
                  </option>
                ))}
              </select>
            )}
            <input
              type="number" min={1} required aria-label={tr("Issue or pull request number")} placeholder={tr("Issue or PR #")}
              value={number} onChange={(e) => setNumber(e.target.value)} className="w-36 rounded-md border p-2 text-sm"
            />
            <label className="flex items-center gap-1 text-sm">
              <input type="checkbox" checked={plan} onChange={(e) => setPlan(e.target.checked)} />
              <T k="Plan first" />
            </label>
            <Button type="submit" variant="outline" disabled={busy}><T k="Start task" /></Button>
          </form>
        </details>
      )}
    </div>
  );
}
