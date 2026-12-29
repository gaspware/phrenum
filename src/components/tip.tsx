"use client";

import { Lightbulb } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

import { T } from "@/lib/i18n/client";
import { readStored, useStored, writeStored } from "@/lib/ui/stored";
import { Button } from "@/components/ui/button";

/** Kept per browser: which tips were read, and whether to show any. */
const SEEN = "plenum:tips";
const OFF = "plenum:tips-off";
const NONE: string[] = [];

/** Explains a feature where it is first of use, until dismissed. */
export function Tip({ id, children, className = "" }: { id: string; children: ReactNode; className?: string }) {
  // The server renders nothing: it cannot know what was read.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const seen = useStored<string[]>(SEEN, NONE);
  const off = useStored(OFF, false);
  if (!mounted || off || seen.includes(id)) return null;
  return (
    <aside className={`bg-primary/5 border-primary/30 flex flex-wrap items-start gap-2 rounded-lg border p-3 text-sm ${className}`}>
      <Lightbulb aria-hidden className="text-primary mt-0.5 size-4 shrink-0" />
      <p className="min-w-40 flex-1">{children}</p>
      <div className="ml-auto flex gap-1">
        <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => writeStored(OFF, true)}>
          <T k="No more tips" />
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => writeStored(SEEN, [...readStored<string[]>(SEEN, NONE), id])}>
          <T k="Got it" />
        </Button>
      </div>
    </aside>
  );
}

/** In settings: every tip again. */
export function ShowTipsAgain() {
  const seen = useStored<string[]>(SEEN, NONE);
  const off = useStored(OFF, false);
  return (
    <Button
      type="button" variant="outline" size="sm" disabled={!off && !seen.length}
      onClick={() => {
        writeStored(SEEN, []);
        writeStored(OFF, false);
      }}
    >
      <T k="Show tips again" />
    </Button>
  );
}
