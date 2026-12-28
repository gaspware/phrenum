"use client";

/** One click from the chat: commit, push and open a pull request for what the task changed. */
import { useCallback, useEffect, useState } from "react";

import { T, useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui/button";
import { FILES_CHANGED, OPEN_SHIP } from "@/lib/files/signals";
import { problem } from "@/lib/ui/problem";
import type { Status } from "@/lib/ui/publish";
import { scoped } from "@/lib/ui/scope";
import { opensPull, shipWork } from "@/lib/ui/ship-work";

export function QuickPull({ projectId, scope, version }: { projectId: string; scope: string; version: number }) {
  const tr = useT();
  const [status, setStatus] = useState<Status>();
  const [doing, setDoing] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const post = useCallback(async <T,>(path: "github" | "changes" | "quality", payload: object) => {
    const response = await fetch(scoped(`/api/projects/${projectId}/${path}`, scope), {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
    }).catch(() => null);
    if (response?.ok) return (response.status === 204 ? {} : await response.json()) as T;
    setError(await problem(response, tr("Request failed")));
    return null;
  }, [projectId, scope, tr]);

  const load = useCallback(async () => {
    // Quiet: a project that cannot be asked about just has no button.
    const response = await fetch(scoped(`/api/projects/${projectId}/github`, scope), {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "status", fetch: false }),
    }).catch(() => null);
    const latest: Status | undefined = response?.ok ? await response.json() : undefined;
    setStatus(latest);
    return latest;
  }, [projectId, scope]);

  useEffect(() => {
    let timer = setTimeout(() => void load(), 500);
    const changed = () => {
      clearTimeout(timer);
      setDone(false);
      timer = setTimeout(() => void load(), 2000);
    };
    window.addEventListener(FILES_CHANGED, changed);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(FILES_CHANGED, changed);
    };
  }, [load, version]);

  async function ship() {
    setError("");
    setDoing(tr("Working…"));
    // Asked again, so that nothing is decided on an old picture.
    const latest = await load();
    if (latest) {
      const shipped = await shipWork({
        status: latest, call: post,
        // A step that worked out after all, such as a description no model would write, leaves no error.
        onStep: (step) => {
          setError("");
          setDoing(tr(step));
        },
        onCommit: () => window.dispatchEvent(new Event(FILES_CHANGED)),
      });
      const after = await load();
      if (shipped) {
        window.dispatchEvent(new Event(FILES_CHANGED));
        setDone(true);
        if (after?.pullRequest?.state === "open") await post("quality", { number: after.pullRequest.number });
      }
    }
    setDoing("");
  }

  if (!status) return null;
  // Never a dead end: what one click cannot do is explained under Ship.
  if (status.merging || status.diverged || status.elsewhere) {
    return (
      <Button type="button" size="sm" variant="outline" className="self-start" onClick={() => window.dispatchEvent(new Event(OPEN_SHIP))}>
        <T k="Sort out publishing" />
      </Button>
    );
  }
  const work = status.files.length > 0 || (status.ahead > 0 && (status.unpushed > 0 || !status.pushed));
  const pull = status.pullRequest;
  const link = pull && (done || pull.state === "open");
  if (!work && !link && !error && !doing) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {(work || doing) && (
        <Button type="button" size="sm" disabled={doing !== ""} onClick={() => void ship()}>
          {doing || (opensPull(status) ? <T k="Open pull request" /> : <T k="Push to pull request #{number}" v={{ number: pull!.number }} />)}
        </Button>
      )}
      {link && !doing && (
        <a className="underline" href={pull.url} target="_blank" rel="noreferrer">
          <T k="Pull request #{number}" v={{ number: pull.number }} />
        </a>
      )}
      {error && <p role="status" className="text-destructive w-full whitespace-pre-wrap">{error}</p>}
    </div>
  );
}
