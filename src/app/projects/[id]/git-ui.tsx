"use client";

/** The pieces every git screen shares, so a state looks the same wherever it shows. */
import {
  CircleCheck, CircleDashed, CircleDot, CircleX, GitBranch, GitMerge, GitPullRequest, GitPullRequestClosed,
  GitPullRequestDraft, LoaderCircle, type LucideIcon,
} from "lucide-react";

import { msg } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { CheckState } from "@/lib/ui/hub";
import { cn } from "@/lib/utils";

const GREEN = "text-green-700 dark:text-green-400";
const PURPLE = "text-purple-700 dark:text-purple-300";

export type State = "open" | "draft" | "merged" | "closed";

export const pullState = (pull: { state: string; draft: boolean }): State =>
  pull.state === "open" && pull.draft ? "draft" : (pull.state as State);

const STATES: Record<State, [LucideIcon, string, string]> = {
  open: [GitPullRequest, msg("open"), `${GREEN} bg-green-600/10`],
  draft: [GitPullRequestDraft, msg("draft"), "text-muted-foreground bg-muted"],
  merged: [GitMerge, msg("merged"), `${PURPLE} bg-purple-600/10`],
  closed: [GitPullRequestClosed, msg("closed"), "text-destructive bg-destructive/10"],
};

export function StateBadge({ state, icon = false }: { state: State; icon?: boolean }) {
  const tr = useT();
  const [Icon, label, color] = STATES[state];
  if (icon) return <Icon aria-label={tr(label)} className={cn("mt-0.5 size-4 shrink-0 bg-transparent", color.split(" ")[0])} />;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium capitalize", color)}>
      <Icon aria-hidden className="size-3.5" />{tr(label)}
    </span>
  );
}

export function IssueIcon({ open }: { open: boolean }) {
  const tr = useT();
  return open ? <CircleDot aria-label={tr("open")} className={cn("mt-0.5 size-4 shrink-0", GREEN)} />
    : <CircleCheck aria-label={tr("closed")} className={cn("mt-0.5 size-4 shrink-0", PURPLE)} />;
}

export function BranchName({ name }: { name: string }) {
  return (
    <span className="bg-muted inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs">
      <GitBranch aria-hidden className="size-3 shrink-0" /><span className="min-w-0 break-all">{name}</span>
    </span>
  );
}

const CHECKS: Record<CheckState, [LucideIcon, string]> = {
  passed: [CircleCheck, GREEN],
  failed: [CircleX, "text-destructive"],
  running: [LoaderCircle, "text-warning animate-spin motion-reduce:animate-none"],
};

export function CheckIcon({ state }: { state: CheckState | null }) {
  const [Icon, color] = state ? CHECKS[state] : [CircleDashed, "text-muted-foreground"];
  return <Icon aria-label={state ?? undefined} aria-hidden={!state} className={cn("size-4 shrink-0", color)} />;
}

const FILES: Record<string, [string, string]> = {
  new: ["A", `${GREEN} border-green-600/40`], added: ["A", `${GREEN} border-green-600/40`],
  changed: ["M", "text-warning border-warning/50"], modified: ["M", "text-warning border-warning/50"],
  deleted: ["D", "text-destructive border-destructive/40"], removed: ["D", "text-destructive border-destructive/40"],
  renamed: ["R", "text-primary border-primary/40"], conflict: ["!", "text-destructive-foreground bg-destructive border-destructive"],
};

/** A letter for what happened to a file, and its name before the folder it is in. */
export function FilePath({ path, status }: { path: string; status: string }) {
  const [letter, color] = FILES[status] ?? FILES.changed;
  const cut = path.lastIndexOf("/") + 1;
  return (
    <span className="flex min-w-0 grow items-center gap-2 text-left">
      <span title={status} className={cn("flex size-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold", color)}>{letter}</span>
      <span className="min-w-0 font-mono text-xs break-all">
        {path.slice(cut)}{cut > 0 && <span className="text-muted-foreground ml-2">{path.slice(0, cut - 1)}</span>}
      </span>
    </span>
  );
}

/** How a line of a diff looks: tinted, so added and removed read at a glance. */
export function diffLine(line: string) {
  if (line.startsWith("diff --git")) return "bg-muted mt-3 rounded-t px-2 py-1 font-semibold first:mt-0";
  if (line.startsWith("@@")) return "bg-primary/5 text-muted-foreground px-2";
  if (line.startsWith("+") && !line.startsWith("+++")) return "bg-green-600/10 px-2";
  if (line.startsWith("-") && !line.startsWith("---")) return "bg-destructive/10 px-2";
  return "px-2";
}
