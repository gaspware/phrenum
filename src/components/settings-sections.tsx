"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { T, useT } from "@/lib/i18n/client";

/**
 * A long settings page, one group at a time, with a search across all of them.
 * Each child `<div data-group="id">` belongs to the group with that id. Nothing is removed from
 * the page, only hidden, so that forms keep all their fields.
 */
export function SettingsSections({ label, groups, children }: {
  label: string; groups: readonly (readonly [string, string])[]; children: ReactNode;
}) {
  const tr = useT();
  const [group, setGroup] = useState(groups[0][0]);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  /** The element a link points at, to be scrolled to once its group shows. */
  const target = useRef<Element>(null);

  // A link to #something opens the group that holds it.
  useEffect(() => {
    const follow = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const found = id ? document.getElementById(id) : null;
      const holder = found?.closest<HTMLElement>("[data-group]") ?? root.current?.querySelector<HTMLElement>(`[data-group="${CSS.escape(id)}"]`);
      if (!holder) return;
      target.current = found;
      setQuery("");
      setGroup(holder.dataset.group!);
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  // After every render: the server may have sent new sections.
  useEffect(() => {
    const words = query.trim().toLowerCase();
    let found = false;
    for (const holder of root.current?.querySelectorAll<HTMLElement>("[data-group]") ?? []) {
      let any = false;
      for (const section of holder.children as HTMLCollectionOf<HTMLElement>) {
        // A form is searched field by field, and keeps its Save button while one matches.
        const parts = section.tagName === "FORM" ? [...(section.children as HTMLCollectionOf<HTMLElement>)].filter((part) => !("savebar" in part.dataset)) : [];
        let match = !words || (parts.length === 0 && Boolean(section.textContent?.toLowerCase().includes(words)));
        for (const part of parts) {
          const hit = !words || Boolean(part.textContent?.toLowerCase().includes(words));
          part.hidden = !hit;
          if (hit && words && part instanceof HTMLDetailsElement) part.open = true;
          match ||= hit;
        }
        section.hidden = !match;
        any ||= match;
      }
      holder.hidden = words ? !any : holder.dataset.group !== group;
      found ||= !holder.hidden;
    }
    const empty = root.current?.querySelector<HTMLElement>("[data-no-match]");
    if (empty) empty.hidden = found;
    target.current?.scrollIntoView();
    target.current = null;
  });

  return (
    <div ref={root} className="space-y-6">
      <div data-sticky-sections className="bg-background sticky top-14 z-20 flex flex-wrap items-center gap-2 py-2">
        <nav aria-label={label} className="bg-muted flex max-w-full gap-1 overflow-x-auto rounded-lg p-1 text-sm whitespace-nowrap">
          {groups.map(([id, name]) => (
            <button
              key={id} type="button" aria-current={!query && group === id ? "page" : undefined}
              onClick={() => { setQuery(""); setGroup(id); }}
              className="text-muted-foreground hover:text-foreground aria-[current=page]:bg-card aria-[current=page]:text-foreground rounded-md px-3 py-1 font-medium aria-[current=page]:shadow-sm"
            >
              {name}
            </button>
          ))}
        </nav>
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label={tr("Search settings")}
          placeholder={tr("Search settings")} className="bg-background min-w-40 flex-1 rounded-md border px-3 py-1.5 text-sm"
        />
      </div>
      {children}
      <p data-no-match hidden className="text-muted-foreground text-sm"><T k="No setting matches." /></p>
    </div>
  );
}
