"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { T, useT } from "@/lib/i18n/client";
import { field } from "@/components/page";
import { Button } from "@/components/ui/button";
import type { DomainCheck } from "@/lib/deploy/domains";
import { problem } from "@/lib/ui/problem";

type State = { domain: string | null; server?: string; via?: "coolify" | "sftp" | null; coolify?: string | null; check?: DomainCheck };

/** A guided setup of the live version's domain: add the records, then HTTPS. */
export function Domain({ projectId }: { projectId: string }) {
  const tr = useT();
  const [state, setState] = useState<State>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const url = `/api/projects/${projectId}/domain`;

  const load = useCallback(async () => {
    setBusy(true);
    const response = await fetch(url).catch(() => null);
    if (response?.ok) setState(await response.json());
    else setError(await problem(response, tr("Could not check the domain")));
    setBusy(false);
  }, [url, tr]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the fetch
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const response = await fetch(url, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
    }).catch(() => null);
    if (!response?.ok) return setError(await problem(response, tr("Request failed")));
    await load();
  }

  const { check, domain, via } = state ?? {};
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-semibold"><T k="Domain" /></h2>
      {state && (
        <form key={domain ?? ""} onSubmit={save} className="space-y-2 text-sm">
          <label className="block">
            <T k="Domain for the live version" />
            <input name="domain" defaultValue={domain ?? ""} placeholder="app.example.com" className={field} />
          </label>
          <details>
            <summary className="text-muted-foreground cursor-pointer"><T k="Advanced" /></summary>
            <label className="mt-2 block">
              <T k="Server address (leave empty to work it out)" />
              <input name="server" defaultValue={state.server ?? ""} placeholder="203.0.113.10" className={field} />
            </label>
          </details>
          <Button type="submit" disabled={busy}><T k="Save and check" /></Button>
        </form>
      )}
      {check && domain && (
        <ol className="list-inside list-decimal space-y-3 text-sm">
          <li>
            <T k="Add this where the domain's DNS is managed:" />
            {check.records.length ? (
              <table className="bg-muted mt-1 w-full rounded-md font-mono text-xs">
                <tbody>
                  {check.records.map((record) => (
                    <tr key={record.value}>
                      <td className="p-2">{record.type}</td><td className="p-2 break-all">{record.name}</td><td className="p-2 break-all">{record.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-muted-foreground"><T k="The server's public address is not known. Enter it under Advanced." /></p>
            )}
            <p role="status" className={check.dns === "ok" ? undefined : "text-destructive"}>
              {check.dns === "ok" ? <T k={"DNS points to the server."} />
                : check.dns === "missing" ? <T k={"No record found yet. A new record can take a while to show."} />
                : check.dns === "elsewhere" ? tr("DNS points to {found}. Change it, unless a proxy such as Cloudflare is in front.", { found: check.found.join(", ") })
                : <T k={"A record exists, but it cannot be compared."} />}
            </p>
          </li>
          <li>
            {via === "coolify" ? (
              <>
                <T k="In Coolify, open the live application and put <0>https://{domain}</0> in Domains, then deploy. Coolify then gets the certificate." v={{ domain: domain }} c={[<code key="0" />]} />{" "}
                {state!.coolify && <a className="underline" href={state!.coolify} target="_blank" rel="noreferrer"><T k="Open Coolify" /></a>}
              </>
            ) : <T k="At your web host, add the domain to the site and turn on HTTPS (often called Let's Encrypt or SSL)." />}
          </li>
          <li>
            <span role="status" className={check.https?.ok ? undefined : "text-destructive"}>
              {!check.https ? <T k={"HTTPS is checked once DNS has a record."} />
                : check.https.ok ? tr("HTTPS works. The certificate is valid until {until}.", { until: new Date(check.https.until!).toLocaleDateString() })
                : tr("HTTPS does not work yet ({problem}).", { problem: check.https.problem })}
            </span>
          </li>
        </ol>
      )}
      {busy && <p className="text-muted-foreground text-sm"><T k="Checking…" /></p>}
      {check && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={load}><T k="Check again" /></Button>}
      {error && <p role="alert" className="text-destructive text-sm">{tr(error)}</p>}
    </section>
  );
}
