"use client";

/** Guided setup of sign-in, payments and other services for the app being built. */
import { useEffect, useState, type FormEvent } from "react";

import { field } from "@/components/page";
import { Button } from "@/components/ui/button";
import { ADDONS, addonTask, type Provider } from "@/lib/addons/catalog";
import { PREFILL } from "@/lib/files/signals";
import { T, useT } from "@/lib/i18n/client";
import { problem } from "@/lib/ui/problem";

type Saved = { name: string; reach: "held" | "preview" | null }[];

const isSetUp = (provider: Provider, saved: Saved) =>
  provider.fields.every((f) => f.optional || saved.some((v) => v.name === f.name));

export function AddonsPanel({ projectId, owner, chat }: { projectId: string; owner: boolean; chat: boolean }) {
  const tr = useT();
  const [saved, setSaved] = useState<Saved>();
  const [open, setOpen] = useState("");
  const url = `/api/projects/${projectId}/addons`;
  useEffect(() => {
    if (!owner) return;
    void fetch(url).then((r) => (r.ok ? (r.json() as Promise<Saved>) : undefined)).catch(() => undefined)
      .then((found) => found && setSaved(found));
  }, [url, owner]);

  if (!owner) return <p className="text-muted-foreground text-sm"><T k="Only the project's owner can set up add-ons." /></p>;
  if (!saved) return <p className="text-muted-foreground text-sm"><T k="Loading…" /></p>;
  return (
    <div className="max-w-2xl space-y-4 text-sm">
      <p className="text-muted-foreground"><T k="Pick a service, enter its keys, then ask for it to be built in. Agents see the names of secret keys, never their values." /></p>
      {ADDONS.map((addon) => {
        const chosen = addon.providers.find((p) => `${addon.id}:${p.id}` === open);
        return (
          <section key={addon.id} className="space-y-2 rounded-md border p-3">
            <div>
              <h3 className="font-medium">{tr(addon.label)}</h3>
              <p className="text-muted-foreground">{tr(addon.about)}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {addon.providers.map((p) => (
                <Button
                  key={p.id} type="button" size="sm" variant={chosen === p ? "default" : "outline"} aria-expanded={chosen === p}
                  onClick={() => setOpen(chosen === p ? "" : `${addon.id}:${p.id}`)}
                >
                  {p.id === "email" ? tr("Email and password") : p.name}
                  {isSetUp(p, saved) && <span aria-label={tr("Set up")}>✓</span>}
                </Button>
              ))}
            </div>
            {chosen && <Setup key={open} url={url} provider={chosen} saved={saved} onSaved={setSaved} chat={chat} />}
          </section>
        );
      })}
    </div>
  );
}

function Setup({ url, provider, saved, onSaved, chat }: {
  url: string; provider: Provider; saved: Saved; onSaved: (saved: Saved) => void; chat: boolean;
}) {
  const tr = useT();
  const has = (name: string) => saved.some((v) => v.name === name);
  const secrets = provider.fields.filter((f) => f.secret);
  const [values, setValues] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState(secrets.some((f) => saved.some((v) => v.name === f.name && v.reach === "preview")));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const done = isSetUp(provider, saved);

  async function send(method: "POST" | "DELETE", body: object) {
    setError("");
    setBusy(true);
    const response = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (response?.ok) {
      onSaved((await response.json()) as Saved);
      setValues({});
    } else setError(await problem(response, tr("Could not save")));
    setBusy(false);
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send("POST", { provider: provider.id, values, preview });
  };

  async function ask() {
    const task = addonTask(provider);
    if (chat) return window.dispatchEvent(new CustomEvent(PREFILL, { detail: task }));
    await navigator.clipboard.writeText(task).then(() => setCopied(true), () => setError(tr("Could not copy")));
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t pt-3">
      {provider.url && (
        <a href={provider.url} target="_blank" rel="noreferrer" className="underline"><T k="Get the keys" /></a>
      )}
      {provider.fields.map((f) => (
        <label key={f.name} className="block space-y-1">
          <span className="flex flex-wrap gap-2">
            <code>{f.name}</code>
            <span className="text-muted-foreground">
              {has(f.name) ? <T k="Saved. Leave empty to keep it." />
                : f.generate ? <T k="Leave empty to have one made." />
                : f.optional ? <T k="Optional" /> : null}
            </span>
          </span>
          <input
            type={f.secret ? "password" : "text"} autoComplete={f.secret ? "new-password" : "off"} spellCheck={false}
            className={`${field} w-full`} value={values[f.name] ?? ""}
            onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
          />
        </label>
      ))}
      {secrets.length > 0 && (
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={preview} onChange={(e) => setPreview(e.target.checked)} />
          <span>
            <T k="Give the secret keys to the preview" />
            <span className="text-muted-foreground block">
              <T k="The preview runs where agents work, so an agent that tried could read them there. Use test keys." />
            </span>
          </span>
        </label>
      )}
      {provider.hosts && (
        <p className="text-muted-foreground">
          <T k="If network access is limited, allow {hosts} in the project settings." v={{ hosts: provider.hosts.join(", ") }} />
        </p>
      )}
      {error && <p role="alert" className="text-destructive">{tr(error)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}><T k="Save keys" /></Button>
        {done && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => void ask()}>
              {chat ? <T k="Add to the app" /> : copied ? <T k="Copied" /> : <T k="Copy instructions" />}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void send("DELETE", { provider: provider.id })}>
              <T k="Remove keys" />
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
