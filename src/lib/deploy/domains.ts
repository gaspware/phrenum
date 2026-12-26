/** A live version's own domain: which DNS records it needs, and whether DNS and HTTPS work. */
import { Resolver } from "node:dns/promises";
import { isIP } from "node:net";
import { connect } from "node:tls";

import { isPublicAddress } from "@/lib/agents/guarded-fetch";

/** A host name with at least one dot, in lower case, or null. */
export function parseDomain(value: string) {
  const name = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
  const label = "[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?";
  const valid = name.length <= 253 && new RegExp(`^(${label}\\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$`).test(name);
  return valid ? name : null;
}

export type DnsRecord = { type: "A" | "AAAA" | "CNAME"; name: string; value: string };
export type Https = { ok: boolean; until?: string; problem?: string };
export type DomainCheck = {
  records: DnsRecord[];
  found: string[];
  dns: "ok" | "missing" | "elsewhere" | "unknown-server";
  /** Null when DNS doesn't lead anywhere that may be called. */
  https: Https | null;
};

export type Lookups = {
  addresses(host: string): Promise<string[]>;
  certificate(address: string, domain: string): Promise<Https>;
};

async function addresses(host: string) {
  if (isIP(host)) return [host];
  // Asks DNS itself, so that a hosts file or a cached miss doesn't answer.
  const resolver = new Resolver({ timeout: 5_000, tries: 2 });
  const found = await Promise.all([resolver.resolve4(host).catch(() => []), resolver.resolve6(host).catch(() => [])]);
  return found.flat();
}

function certificate(address: string, domain: string) {
  return new Promise<Https>((resolve) => {
    const socket = connect({ host: address, port: 443, servername: domain, rejectUnauthorized: false, timeout: 8_000 });
    const done = (result: Https) => {
      socket.destroy();
      resolve(result);
    };
    socket.on("secureConnect", () => {
      const until = socket.getPeerCertificate().valid_to;
      done(socket.authorized ? { ok: true, until } : { ok: false, problem: String(socket.authorizationError), until });
    });
    socket.on("timeout", () => done({ ok: false, problem: "timeout" }));
    socket.on("error", (error: Error & { code?: string }) => done({ ok: false, problem: error.code ?? error.message }));
  });
}

const lookups: Lookups = { addresses, certificate };

/** `server` is a host name or address that the domain should lead to; empty when not known. */
export async function checkDomain(domain: string, server: string, look: Lookups = lookups): Promise<DomainCheck> {
  const [wanted, found] = await Promise.all([server ? look.addresses(server) : [], look.addresses(domain)]);
  const target = wanted.filter(isPublicAddress);
  // A subdomain can point at the server's name; the root of a domain cannot.
  const records: DnsRecord[] = server && !isIP(server) && server !== domain && domain.split(".").length > 2
    ? [{ type: "CNAME", name: domain, value: server }]
    : target.map((value) => ({ type: isIP(value) === 6 ? "AAAA" : "A", name: domain, value }));
  const dns = !found.length ? "missing"
    : !target.length ? "unknown-server"
    : found.every((address) => target.includes(address)) ? "ok" : "elsewhere";
  const reachable = found.find((address) => isIP(address) === 4 && isPublicAddress(address)) ?? found.find(isPublicAddress);
  return { records, found, dns, https: reachable ? await look.certificate(reachable, domain) : null };
}
