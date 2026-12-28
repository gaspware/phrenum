/** Commit, push and open a pull request, from wherever the work is. Shared by the chat and the Ship view. */
import { msg } from "@/lib/i18n";
import type { Status } from "./publish";

export type Text = { title: string; body: string };

/** Posts to one of the project's routes; null when it failed, which the caller has already shown. */
export type Call = <T>(path: "github" | "changes", payload: object) => Promise<T | null>;

/** A merged pull request does not take more work, so anything but an open one means a new one. */
export const opensPull = (status: Status) => status.pullRequest?.state !== "open";

type Input = {
  status: Status;
  call: Call;
  /** What the user typed; an empty title is written for them. */
  text?: Text;
  /** Where a new pull request goes. */
  base?: string;
  /** The files to commit; all when left out. */
  paths?: string[];
  onStep: (step: string) => void;
  onCommit: () => void;
};

export async function shipWork({ status, call, text, base = status.baseBranch, paths, onStep, onCommit }: Input) {
  const opens = opensPull(status);
  const commit = status.files.length > 0;
  let written = { title: text?.title.trim() ?? "", body: text?.body ?? "" };
  if (!written.title && (commit || opens)) {
    onStep(msg("Writing the description…"));
    const made = await call<Text>("github", { action: "suggest", base });
    const count = paths?.length ?? status.files.length;
    written = {
      title: made?.title ?? status.commits[0]?.subject ?? `Update ${count} ${count === 1 ? "file" : "files"}`,
      body: written.body || made?.body || "",
    };
  }
  // The merged commits would show up again in the new pull request.
  if (status.stale) {
    onStep(msg("Starting fresh…"));
    if (!(await call("github", { action: "fresh", confirmed: true, base }))) return false;
  }
  if (commit) {
    onStep(msg("Committing…"));
    const message = written.body ? `${written.title}\n\n${written.body}` : written.title;
    if (!(await call("changes", { message, paths }))) return false;
    onCommit();
  }
  onStep(msg("Pushing…"));
  if (!(await call("github", { action: "push", confirmed: true, base }))) return false;
  if (!opens) return true;
  onStep(msg("Opening the pull request…"));
  return Boolean(await call("github", { action: "pull-request", confirmed: true, base, ...written }));
}
