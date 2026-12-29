"use client";

/** The letter that says how a file differs. Apart from the editor's marks, so that the file list does not load the editor. */
import { browserT, msg } from "@/lib/i18n";
import type { Mark } from "@/lib/files/git";

const NAMES: Record<Mark, [string, string]> = {
  M: [msg("Modified"), "text-amber-700 dark:text-amber-400"],
  R: [msg("Renamed"), "text-sky-700 dark:text-sky-400"],
  A: [msg("Added"), "text-green-700 dark:text-green-400"],
  U: [msg("Untracked"), "text-green-700 dark:text-green-400"],
  D: [msg("Deleted"), "text-red-700 dark:text-red-400"],
  "!": [msg("Conflict"), "text-red-700 dark:text-red-400"],
};

export function GitMark({ mark }: { mark: Mark }) {
  const [name, color] = NAMES[mark];
  return <span title={browserT(name)} aria-label={browserT(name)} role="img" className={`shrink-0 px-1 font-mono text-xs ${color}`}>{mark}</span>;
}
