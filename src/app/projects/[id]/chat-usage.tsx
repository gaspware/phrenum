"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { conversationUsage } from "@/lib/agents/budget";
import { T } from "@/lib/i18n/client";
import { formatTokens, formatUsd } from "@/lib/usage/format";

type Usage = Awaited<ReturnType<typeof conversationUsage>>;

/** Tokens used, under the composer. `changed` is read again whenever the conversation moves on. */
export function ChatUsage({ projectId, conversationId, changed }: { projectId: string; conversationId: string; changed: string }) {
  const [usage, setUsage] = useState<Usage>();

  useEffect(() => {
    let current = true;
    void fetch(`/api/projects/${projectId}/usage?conversation=${conversationId}`)
      .then(async (response) => {
        if (response.ok && current) setUsage(await response.json() as Usage);
      })
      .catch(() => {});
    return () => { current = false; };
  }, [projectId, conversationId, changed]);

  // Claude Code and other terminal agents are billed elsewhere, so there may be nothing to show.
  if (!usage?.run || !usage.chat.tokens) return null;
  const { run, chat, week } = usage;
  const resets = new Date(week.resetsAt).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <p className="text-muted-foreground shrink-0 text-xs max-lg:overflow-x-auto max-lg:whitespace-nowrap">
      {run.limit === null
        ? <T k="Last run: {used} tokens, no limit" v={{ used: formatTokens(run.tokens) }} />
        : <T k="Last run: {used} of {max} tokens" v={{ used: formatTokens(run.tokens), max: formatTokens(run.limit) }} />}
      {" · "}
      <T k="This chat: {used} tokens, about {cost}" v={{ used: formatTokens(chat.tokens), cost: formatUsd(chat.costUsd) }} />
      {" · "}
      {week.limit === null
        ? <T k="This week: {used} tokens, no limit" v={{ used: formatTokens(week.tokens) }} />
        : <T k="This week: {used} of {max} tokens, resets {when}" v={{ used: formatTokens(week.tokens), max: formatTokens(week.limit), when: resets }} />}
      {" · "}
      <Link className="underline" href={`/projects/${projectId}/settings`}><T k="Limits" /></Link>
    </p>
  );
}
