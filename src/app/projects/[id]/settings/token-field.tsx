"use client";

import { useState } from "react";

import { T, useT } from "@/lib/i18n/client";

/** A token limit with its own "Unlimited" box. An empty field is what saves as unlimited. */
export function TokenField({ name, label, value, fallback, className }: {
  name: string; label: string; value: string; fallback: string; className: string;
}) {
  const tr = useT();
  const [typed, setTyped] = useState(value);
  // What unticking brings back.
  const [last, setLast] = useState(value || fallback);
  return (
    <div>
      <label className="block">
        {label}
        <input
          name={name} value={typed} placeholder={tr("Unlimited")} className={className}
          onChange={(e) => setTyped(e.target.value)}
        />
      </label>
      <label className="mt-1 flex items-center gap-2">
        <input
          type="checkbox" checked={!typed.trim()}
          onChange={(e) => {
            if (e.target.checked) setLast(typed);
            setTyped(e.target.checked ? "" : last);
          }}
        />
        <T k="Unlimited" />
      </label>
    </div>
  );
}
